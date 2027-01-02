import {
  generateRoomCode,
  getActiveParticipants,
  getPool,
  isDatabaseConfigured,
  mapFavoriteRow,
  mapMessageRow,
  mapPartyRow,
  mapProgressRow,
  normalizeRoomCode,
  notifyPartyEvent,
} from "./db";
import { canControlRoom, formatClock } from "./sync";
import type {
  FavoriteItem,
  MediaType,
  PartyMessage,
  PartyParticipant,
  PartyPermissionAction,
  PartySnapshotResponse,
  PartyState,
  PartyStateAction,
  WatchProgressItem,
} from "./types";

export async function pgCheckHealth(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  try {
    await getPool().query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function pgCreateParty(input: {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  season: number;
  episode: number;
  startPositionSec: number;
  clientId: string;
  displayName: string;
}): Promise<{ party: PartyState; serverNowMs: number }> {
  const serverNowMs = Date.now();
  const pool = getPool();
  let createdRow: Record<string, unknown> | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(6);
    try {
      const insert = await pool.query(
        `INSERT INTO public.parties (
          code, media_type, tmdb_id, title, poster_path, backdrop_path,
          season, episode, started, is_playing, position_sec, duration_sec,
          state_updated_at, revision, updated_by, host_client_id, host_name
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,false,$9,0,$10,1,$11,$12,$13)
        RETURNING *`,
        [
          code,
          input.mediaType,
          input.tmdbId,
          input.title,
          input.posterPath,
          input.backdropPath,
          input.season,
          input.episode,
          input.startPositionSec,
          serverNowMs,
          input.displayName,
          input.clientId,
          input.displayName,
        ]
      );
      createdRow = insert.rows[0];
      break;
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode !== "23505") throw err;
    }
  }

  if (!createdRow) {
    throw new Error("Could not allocate a unique party code.");
  }

  const party = mapPartyRow(createdRow);

  await Promise.all([
    pool.query(
      `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, is_admin, control_requested, ready_to_play, last_seen_at)
       VALUES ($1, $2, $3, true, true, false, false, now())
       ON CONFLICT (party_code, client_id)
       DO UPDATE SET display_name = excluded.display_name, is_host = true, is_admin = true, last_seen_at = now()`,
      [party.code, input.clientId, input.displayName]
    ),
    pool.query(
      `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
       VALUES ($1, $2, $3, $4, 'system')`,
      [
        party.code,
        input.clientId,
        input.displayName,
        `started the watch party for ${input.title}`,
      ]
    ),
  ]);

  return { party, serverNowMs };
}

export async function pgGetPartySnapshot(
  rawCode: string
): Promise<PartySnapshotResponse | null> {
  const code = normalizeRoomCode(rawCode);
  if (!code) return null;

  const pool = getPool();
  const partyRes = await pool.query(
    "SELECT * FROM public.parties WHERE code = $1",
    [code]
  );
  if (partyRes.rowCount === 0) return null;

  const [participants, messagesRes] = await Promise.all([
    getActiveParticipants(code),
    pool.query(
      `SELECT * FROM (
         SELECT * FROM public.party_messages
         WHERE party_code = $1
         ORDER BY id DESC
         LIMIT 60
       ) sub
       ORDER BY id ASC`,
      [code]
    ),
  ]);

  return {
    party: mapPartyRow(partyRes.rows[0]),
    participants,
    messages: messagesRes.rows.map(mapMessageRow),
    serverNowMs: Date.now(),
  };
}

export async function pgUpdatePartyState(input: {
  code: string;
  action: PartyStateAction;
  clientId: string;
  progressClientId: string;
  displayName: string;
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  media?: {
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    season: number;
    episode: number;
  };
}): Promise<{
  notFound?: boolean;
  forbidden?: boolean;
  party?: PartyState;
  participants?: PartyParticipant[];
  systemMessage?: PartyMessage | null;
  serverNowMs: number;
}> {
  const code = normalizeRoomCode(input.code);
  const serverNowMs = Date.now();
  const pool = getPool();

  const existingRes = await pool.query(
    "SELECT * FROM public.parties WHERE code = $1",
    [code]
  );
  if (existingRes.rowCount === 0) {
    return { notFound: true, serverNowMs };
  }

  const currentParty = mapPartyRow(existingRes.rows[0]);
  // Only the Host or granted Room Admins can start, pause, seek, or switch titles.
  const requiresControl =
    input.action === "media" ||
    input.action === "force_start" ||
    input.action === "play" ||
    input.action === "pause" ||
    input.action === "seek";

  if (requiresControl) {
    const activeMembers = await getActiveParticipants(code);
    if (!canControlRoom(currentParty.hostClientId, activeMembers, input.clientId)) {
      return {
        forbidden: true,
        party: currentParty,
        participants: activeMembers,
        serverNowMs,
      };
    }
  }

  let party = currentParty;
  let participants: PartyParticipant[] | undefined;
  let systemNote = "";
  let broadcastActorId: string | undefined = input.clientId;

  if (input.action === "media" && input.media) {
    const m = input.media;
    const [res] = await Promise.all([
      pool.query(
        `UPDATE public.parties
         SET media_type = $2, tmdb_id = $3, title = $4, poster_path = $5,
             backdrop_path = $6, season = $7, episode = $8, started = false,
             is_playing = false, position_sec = 0, duration_sec = 0,
             state_updated_at = $9, revision = revision + 1, updated_by = $10
         WHERE code = $1
         RETURNING *`,
        [
          code,
          m.mediaType,
          m.tmdbId,
          m.title,
          m.posterPath,
          m.backdropPath,
          m.season,
          m.episode,
          serverNowMs,
          input.displayName,
        ]
      ),
      pool.query(
        "UPDATE public.party_participants SET ready_to_play = false WHERE party_code = $1",
        [code]
      ),
    ]);
    party = mapPartyRow(res.rows[0]);
    participants = await getActiveParticipants(code);
    systemNote =
      m.mediaType === "tv"
        ? `switched to ${m.title} (S${String(m.season).padStart(2, "0")}E${String(m.episode).padStart(2, "0")}).`
        : `switched to ${m.title}.`;
  } else if (
    !currentParty.started &&
    (input.action === "force_start" || input.action === "play")
  ) {
    const [res] = await Promise.all([
      pool.query(
        `UPDATE public.parties
         SET started = true, is_playing = true, state_updated_at = $2,
             revision = revision + 1, updated_by = $3
         WHERE code = $1
         RETURNING *`,
        [code, serverNowMs, input.displayName]
      ),
      pool.query(
        "UPDATE public.party_participants SET ready_to_play = true WHERE party_code = $1",
        [code]
      ),
    ]);
    party = mapPartyRow(res.rows[0]);
    participants = await getActiveParticipants(code);
    broadcastActorId = undefined;
    systemNote = "started playback for everyone";
  } else if (!currentParty.started && input.action === "unready") {
    if (input.clientId) {
      await pool.query(
        `UPDATE public.party_participants
         SET ready_to_play = false, last_seen_at = now()
         WHERE party_code = $1 AND client_id = $2`,
        [code, input.clientId]
      );
    }
    participants = await getActiveParticipants(code);
    await notifyPartyEvent(code, { type: "presence", participants });
    return {
      party: currentParty,
      participants,
      systemMessage: null,
      serverNowMs,
    };
  } else {
    const nextIsPlaying =
      input.action === "play"
        ? currentParty.started
        : input.action === "pause"
          ? false
          : input.isPlaying && currentParty.started;

    const res = await pool.query(
      `UPDATE public.parties
       SET is_playing = $2,
           position_sec = $3::double precision,
           duration_sec = CASE WHEN $4::double precision > 0 THEN $4::double precision ELSE duration_sec END,
           state_updated_at = $5,
           revision = revision + 1,
           updated_by = $6
       WHERE code = $1
       RETURNING *`,
      [
        code,
        nextIsPlaying,
        input.positionSec,
        input.durationSec,
        serverNowMs,
        input.displayName,
      ]
    );
    party = mapPartyRow(res.rows[0]);
    // Skip persisting noisy routine pause/resume/seek rows in party_messages.
  }

  let systemMessage: PartyMessage | null = null;
  const sideEffects: Array<Promise<unknown>> = [];

  if (systemNote) {
    sideEffects.push(
      pool
        .query(
          `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
           VALUES ($1, $2, $3, $4, 'system')
           RETURNING *`,
          [code, input.clientId || "system", input.displayName, systemNote]
        )
        .then((msgRes) => {
          systemMessage = mapMessageRow(msgRes.rows[0]);
        })
    );
  }

  if (
    input.progressClientId &&
    party.started &&
    party.positionSec >= 0 &&
    input.action !== "seek"
  ) {
    sideEffects.push(
      pgUpsertWatchProgress({
        clientId: input.progressClientId,
        mediaType: party.mediaType,
        tmdbId: party.tmdbId,
        title: party.title,
        backdropPath: party.backdropPath,
        posterPath: party.posterPath,
        season: party.season,
        episode: party.episode,
        positionSec: party.positionSec,
        durationSec: party.durationSec,
      })
    );
  }

  if (sideEffects.length > 0) {
    await Promise.all(sideEffects);
  }

  const notifyCalls: Array<Promise<void>> = [
    notifyPartyEvent(code, {
      type: "state",
      party,
      participants,
      serverNowMs,
      actorClientId: broadcastActorId,
    }),
  ];
  if (participants) {
    notifyCalls.push(notifyPartyEvent(code, { type: "presence", participants }));
  }
  if (systemMessage) {
    notifyCalls.push(
      notifyPartyEvent(code, { type: "message", message: systemMessage })
    );
  }
  await Promise.all(notifyCalls);

  return { party, participants, systemMessage, serverNowMs };
}

export async function pgUpdateParticipantPermission(input: {
  code: string;
  action: PartyPermissionAction;
  actorClientId: string;
  actorDisplayName: string;
  targetClientId?: string;
}): Promise<{
  notFound?: boolean;
  forbidden?: boolean;
  error?: string;
  party?: PartyState;
  participants?: PartyParticipant[];
  systemMessage?: PartyMessage | null;
  serverNowMs?: number;
}> {
  const code = normalizeRoomCode(input.code);
  const serverNowMs = Date.now();
  const pool = getPool();
  const partyRes = await pool.query(
    "SELECT * FROM public.parties WHERE code = $1",
    [code]
  );
  if (partyRes.rowCount === 0) return { notFound: true };

  const currentParty = mapPartyRow(partyRes.rows[0]);
  const hostClientId = currentParty.hostClientId;
  const isHost = hostClientId === input.actorClientId;
  let updatedParty: PartyState | undefined;
  let systemNote = "";

  if (input.action === "request") {
    if (isHost) {
      const participants = await getActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    await pool.query(
      `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, is_admin, control_requested, ready_to_play, last_seen_at)
       VALUES ($1, $2, $3, false, false, true, false, now())
       ON CONFLICT (party_code, client_id)
       DO UPDATE SET display_name = excluded.display_name, control_requested = CASE WHEN public.party_participants.is_admin THEN false ELSE true END, last_seen_at = now()`,
      [code, input.actorClientId, input.actorDisplayName]
    );
    systemNote = "requested admin control";
  } else if (input.action === "claim_host") {
    if (isHost) {
      const participants = await getActiveParticipants(code);
      return { party: currentParty, participants, systemMessage: null, serverNowMs };
    }
    // Reject claim if the current host was seen online within the last 60 seconds.
    const hostActive = await pool.query(
      `SELECT 1 FROM public.party_participants
       WHERE party_code = $1 AND client_id = $2
         AND last_seen_at > now() - interval '60 seconds'`,
      [code, hostClientId]
    );
    if (hostActive.rowCount && hostActive.rowCount > 0) {
      return {
        forbidden: true,
        error: "The current host is still active in this room.",
      };
    }

    const [pUpd] = await Promise.all([
      pool.query(
        `UPDATE public.parties
         SET host_client_id = $2, host_name = $3, revision = revision + 1, updated_by = $3
         WHERE code = $1
         RETURNING *`,
        [code, input.actorClientId, input.actorDisplayName]
      ),
      pool.query(
        `UPDATE public.party_participants
         SET is_host = false
         WHERE party_code = $1 AND client_id <> $2`,
        [code, input.actorClientId]
      ),
      pool.query(
        `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, is_admin, control_requested, ready_to_play, last_seen_at)
         VALUES ($1, $2, $3, true, true, false, false, now())
         ON CONFLICT (party_code, client_id)
         DO UPDATE SET display_name = excluded.display_name, is_host = true, is_admin = true, control_requested = false, last_seen_at = now()`,
        [code, input.actorClientId, input.actorDisplayName]
      ),
    ]);
    updatedParty = mapPartyRow(pUpd.rows[0]);
    systemNote = "claimed host while the previous host was away";
  } else if (input.action === "transfer_host") {
    if (!isHost) {
      return { forbidden: true };
    }
    const targetId = (input.targetClientId ?? "").trim();
    if (!targetId || targetId === hostClientId) {
      const participants = await getActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    const targetRes = await pool.query(
      `SELECT display_name FROM public.party_participants
       WHERE party_code = $1 AND client_id = $2`,
      [code, targetId]
    );
    if (targetRes.rowCount === 0) {
      const participants = await getActiveParticipants(code);
      return { participants, systemMessage: null };
    }
    const targetName = String(targetRes.rows[0].display_name || "Viewer");

    const [pUpd] = await Promise.all([
      pool.query(
        `UPDATE public.parties
         SET host_client_id = $2, host_name = $3, revision = revision + 1, updated_by = $4
         WHERE code = $1
         RETURNING *`,
        [code, targetId, targetName, input.actorDisplayName]
      ),
      pool.query(
        `UPDATE public.party_participants
         SET is_host = false, is_admin = true
         WHERE party_code = $1 AND client_id = $2`,
        [code, hostClientId]
      ),
      pool.query(
        `UPDATE public.party_participants
         SET is_host = true, is_admin = true, control_requested = false
         WHERE party_code = $1 AND client_id = $2`,
        [code, targetId]
      ),
    ]);
    updatedParty = mapPartyRow(pUpd.rows[0]);
    systemNote = `made ${targetName} the room host`;
  } else {
    if (!isHost) {
      return { forbidden: true };
    }
    const targetId = (input.targetClientId ?? "").trim();
    if (!targetId || targetId === hostClientId) {
      const participants = await getActiveParticipants(code);
      return { participants, systemMessage: null };
    }

    const nextAdmin = input.action === "grant";
    const upd = await pool.query(
      input.action === "dismiss"
        ? `UPDATE public.party_participants
           SET control_requested = false
           WHERE party_code = $1 AND client_id = $2
           RETURNING display_name`
        : `UPDATE public.party_participants
           SET is_admin = $3, control_requested = false
           WHERE party_code = $1 AND client_id = $2
           RETURNING display_name`,
      input.action === "dismiss" ? [code, targetId] : [code, targetId, nextAdmin]
    );
    const targetName =
      upd.rows[0]?.display_name ? String(upd.rows[0].display_name) : "viewer";
    if (input.action === "grant") {
      systemNote = `gave admin control to ${targetName}`;
    } else if (input.action === "revoke") {
      systemNote = `removed admin control from ${targetName}`;
    }
  }

  const participants = await getActiveParticipants(code);
  let systemMessage: PartyMessage | null = null;
  if (systemNote) {
    const msgRes = await pool.query(
      `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
       VALUES ($1, $2, $3, $4, 'system')
       RETURNING *`,
      [code, input.actorClientId, input.actorDisplayName, systemNote]
    );
    systemMessage = mapMessageRow(msgRes.rows[0]);
  }

  const notifyCalls: Array<Promise<void>> = [
    notifyPartyEvent(code, { type: "presence", participants }),
  ];
  if (updatedParty) {
    notifyCalls.push(
      notifyPartyEvent(code, {
        type: "state",
        party: updatedParty,
        participants,
        serverNowMs,
      })
    );
  }
  if (systemMessage) {
    notifyCalls.push(
      notifyPartyEvent(code, { type: "message", message: systemMessage })
    );
  }
  await Promise.all(notifyCalls);

  return { party: updatedParty, participants, systemMessage, serverNowMs };
}

export async function pgHeartbeatPresence(input: {
  code: string;
  clientId: string;
  displayName: string;
  announce: boolean;
}): Promise<{ notFound?: boolean; participants?: PartyParticipant[] }> {
  const code = normalizeRoomCode(input.code);
  const pool = getPool();
  if (!input.announce) {
    const upd = await pool.query(
      "UPDATE public.party_participants SET last_seen_at = now() WHERE party_code = $1 AND client_id = $2",
      [code, input.clientId]
    );
    if (upd.rowCount && upd.rowCount > 0) {
      return {};
    }
  }

  const partyRes = await pool.query(
    "SELECT host_client_id FROM public.parties WHERE code = $1",
    [code]
  );
  if (partyRes.rowCount === 0) return { notFound: true };

  const isHost = partyRes.rows[0].host_client_id === input.clientId;
  await pool.query(
    `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, is_admin, control_requested, ready_to_play, last_seen_at)
     VALUES ($1, $2, $3, $4, $4, false, false, now())
     ON CONFLICT (party_code, client_id)
     DO UPDATE SET display_name = excluded.display_name, is_host = excluded.is_host, is_admin = (public.party_participants.is_admin OR excluded.is_host), last_seen_at = now()`,
    [code, input.clientId, input.displayName, isHost]
  );

  const participants = await getActiveParticipants(code);
  if (input.announce) {
    await notifyPartyEvent(code, { type: "presence", participants });
  }
  return { participants };
}

export async function pgRemovePresence(input: {
  code: string;
  clientId: string;
}): Promise<{ participants: PartyParticipant[] }> {
  const code = normalizeRoomCode(input.code);
  const pool = getPool();

  await pool.query(
    "DELETE FROM public.party_participants WHERE party_code = $1 AND client_id = $2",
    [code, input.clientId]
  );
  const participants = await getActiveParticipants(code);
  await notifyPartyEvent(code, { type: "presence", participants });
  return { participants };
}

export async function pgCreatePartyMessage(input: {
  code: string;
  clientId: string;
  displayName: string;
  body: string;
}): Promise<PartyMessage> {
  const code = normalizeRoomCode(input.code);
  const res = await getPool().query(
    `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
     VALUES ($1, $2, $3, $4, 'chat')
     RETURNING *`,
    [code, input.clientId, input.displayName, input.body]
  );
  const message = mapMessageRow(res.rows[0]);
  await notifyPartyEvent(code, { type: "message", message });
  return message;
}

export async function pgGetWatchProgress(
  clientId: string
): Promise<WatchProgressItem[]> {
  const res = await getPool().query(
    `SELECT * FROM public.watch_progress
     WHERE client_id = $1
     ORDER BY updated_at DESC
     LIMIT 12`,
    [clientId]
  );
  return res.rows.map(mapProgressRow);
}

export async function pgDeleteWatchProgress(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
}): Promise<void> {
  await getPool().query(
    `DELETE FROM public.watch_progress
     WHERE client_id = $1 AND media_type = $2 AND tmdb_id = $3`,
    [input.clientId, input.mediaType, input.tmdbId]
  );
}

export async function pgUpsertWatchProgress(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  backdropPath: string | null;
  posterPath: string | null;
  season: number;
  episode: number;
  positionSec: number;
  durationSec: number;
}): Promise<WatchProgressItem> {
  const res = await getPool().query(
    `INSERT INTO public.watch_progress (
       client_id, media_type, tmdb_id, title, backdrop_path, poster_path,
       season, episode, position_sec, duration_sec, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::double precision,$10::double precision,now())
     ON CONFLICT (client_id, media_type, tmdb_id)
     DO UPDATE SET
       title = excluded.title,
       backdrop_path = coalesce(excluded.backdrop_path, public.watch_progress.backdrop_path),
       poster_path = coalesce(excluded.poster_path, public.watch_progress.poster_path),
       season = excluded.season,
       episode = excluded.episode,
       position_sec = excluded.position_sec,
       duration_sec = CASE WHEN excluded.duration_sec > 0 THEN excluded.duration_sec ELSE public.watch_progress.duration_sec END,
       updated_at = now()
     RETURNING *`,
    [
      input.clientId,
      input.mediaType,
      input.tmdbId,
      input.title,
      input.backdropPath,
      input.posterPath,
      input.season,
      input.episode,
      input.positionSec,
      input.durationSec,
    ]
  );
  return mapProgressRow(res.rows[0]);
}

export async function pgGetFavorites(clientId: string): Promise<FavoriteItem[]> {
  const res = await getPool().query(
    `SELECT * FROM public.favorites
     WHERE client_id = $1
     ORDER BY created_at DESC`,
    [clientId]
  );
  return res.rows.map(mapFavoriteRow);
}

export async function pgToggleFavorite(input: {
  clientId: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  voteAverage: number | null;
  releaseYear: string | null;
}): Promise<{ favorited: boolean }> {
  const pool = getPool();
  const existing = await pool.query(
    `DELETE FROM public.favorites
     WHERE client_id = $1 AND media_type = $2 AND tmdb_id = $3
     RETURNING tmdb_id`,
    [input.clientId, input.mediaType, input.tmdbId]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    return { favorited: false };
  }
  await pool.query(
    `INSERT INTO public.favorites (
       client_id, media_type, tmdb_id, title, poster_path, backdrop_path, vote_average, release_year
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      input.clientId,
      input.mediaType,
      input.tmdbId,
      input.title,
      input.posterPath,
      input.backdropPath,
      input.voteAverage,
      input.releaseYear,
    ]
  );
  return { favorited: true };
}
