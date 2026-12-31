import { NextResponse } from "next/server";
import { checkBeamCubeAvailability } from "@/lib/beamcube";
import {
  getActiveParticipants,
  getPool,
  isDatabaseConfigured,
  mapMessageRow,
  mapPartyRow,
  normalizeRoomCode,
  notifyPartyEvent,
} from "@/lib/db";
import { evaluateReadyGate, formatClock } from "@/lib/sync";
import { getMediaDetails, isTmdbConfigured } from "@/lib/tmdb";
import type { MediaType, PartyMessage, PartyParticipant } from "@/lib/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured." },
      { status: 503 }
    );
  }

  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = String(body.action ?? "");
  if (!["play", "unready", "pause", "seek", "media"].includes(action)) {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  }

  const clientId = String(body.clientId ?? "").trim().slice(0, 80);
  const progressClientId = String(body.profileClientId ?? clientId)
    .trim()
    .slice(0, 80);
  const displayName =
    String(body.displayName ?? "Viewer").trim().slice(0, 32) || "Viewer";
  const serverNowMs = Date.now();
  const pool = getPool();

  try {
    const existingRes = await pool.query(
      "SELECT * FROM public.parties WHERE code = $1",
      [code]
    );
    if (existingRes.rowCount === 0) {
      return NextResponse.json(
        { error: "Watch party not found" },
        { status: 404 }
      );
    }

    const currentParty = mapPartyRow(existingRes.rows[0]);
    let party = currentParty;
    let participants: PartyParticipant[] | undefined;
    let systemNote = "";
    let broadcastActorId: string | undefined = clientId;

    if (action === "media") {
      const mediaType: MediaType = body.mediaType === "tv" ? "tv" : "movie";
      const tmdbId = Math.trunc(Number(body.tmdbId));
      const season = Math.max(1, Math.trunc(Number(body.season ?? 1) || 1));
      const episode = Math.max(1, Math.trunc(Number(body.episode ?? 1) || 1));
      let title = String(body.title ?? "").trim().slice(0, 180);
      let posterPath =
        typeof body.posterPath === "string" ? body.posterPath : null;
      let backdropPath =
        typeof body.backdropPath === "string" ? body.backdropPath : null;

      if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
        return NextResponse.json({ error: "Invalid tmdbId" }, { status: 400 });
      }

      if (!title && isTmdbConfigured()) {
        const details = await getMediaDetails(mediaType, tmdbId).catch(
          () => null
        );
        if (details) {
          title = details.title;
          posterPath = posterPath ?? details.posterPath;
          backdropPath = backdropPath ?? details.backdropPath;
        }
      }
      if (!title) {
        const bc = await checkBeamCubeAvailability(
          mediaType,
          tmdbId,
          season,
          episode
        );
        title =
          bc.title ?? `${mediaType === "tv" ? "Series" : "Movie"} #${tmdbId}`;
      }

      const res = await pool.query(
        `UPDATE public.parties
         SET media_type = $2,
             tmdb_id = $3,
             title = $4,
             poster_path = $5,
             backdrop_path = $6,
             season = $7,
             episode = $8,
             started = false,
             is_playing = false,
             position_sec = 0,
             duration_sec = 0,
             state_updated_at = $9,
             revision = revision + 1,
             updated_by = $10
         WHERE code = $1
         RETURNING *`,
        [
          code,
          mediaType,
          tmdbId,
          title,
          posterPath,
          backdropPath,
          season,
          episode,
          serverNowMs,
          displayName,
        ]
      );
      await pool.query(
        "UPDATE public.party_participants SET ready_to_play = false WHERE party_code = $1",
        [code]
      );
      party = mapPartyRow(res.rows[0]);
      participants = await getActiveParticipants(code);
      systemNote =
        mediaType === "tv"
          ? `switched to ${title} (S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}). Press Play together to begin.`
          : `switched to ${title}. Press Play together to begin.`;
    } else if (!currentParty.started && action === "play") {
      // Ready-check start gate: everyone in the room presses Play before playback starts.
      if (clientId) {
        const isHost = currentParty.hostClientId === clientId;
        await pool.query(
          `INSERT INTO public.party_participants (party_code, client_id, display_name, is_host, ready_to_play, last_seen_at)
           VALUES ($1, $2, $3, $4, true, now())
           ON CONFLICT (party_code, client_id)
           DO UPDATE SET display_name = excluded.display_name, ready_to_play = true, last_seen_at = now()`,
          [code, clientId, displayName, isHost]
        );
      }

      participants = await getActiveParticipants(code);
      const gate = evaluateReadyGate(participants);

      if (gate.allReady) {
        const res = await pool.query(
          `UPDATE public.parties
           SET started = true,
               is_playing = true,
               state_updated_at = $2,
               revision = revision + 1,
               updated_by = $3
           WHERE code = $1
           RETURNING *`,
          [code, serverNowMs, displayName]
        );
        party = mapPartyRow(res.rows[0]);
        broadcastActorId = undefined; // Trigger synchronized start on EVERY client including the final clicker.
        systemNote =
          gate.total > 1
            ? `pressed Play (${gate.readyCount}/${gate.total}). Starting together!`
            : "started playback";
      } else {
        const res = await pool.query(
          `UPDATE public.parties
           SET revision = revision + 1,
               updated_by = $2
           WHERE code = $1
           RETURNING *`,
          [code, displayName]
        );
        party = mapPartyRow(res.rows[0]);
        systemNote = `is ready to play (${gate.readyCount}/${gate.total})`;
      }
    } else if (!currentParty.started && action === "unready") {
      if (clientId) {
        await pool.query(
          `UPDATE public.party_participants
           SET ready_to_play = false, last_seen_at = now()
           WHERE party_code = $1 AND client_id = $2`,
          [code, clientId]
        );
      }
      participants = await getActiveParticipants(code);
      await notifyPartyEvent(code, { type: "presence", participants });
      return NextResponse.json({
        party: currentParty,
        participants,
        systemMessage: null,
        serverNowMs,
      });
    } else {
      // Once started: pause pauses immediately; resume continues immediately; seek jumps everyone.
      const positionSec = Math.max(0, Number(body.positionSec ?? 0) || 0);
      const durationSec = Math.max(0, Number(body.durationSec ?? 0) || 0);
      const nextIsPlaying =
        action === "play"
          ? currentParty.started
          : action === "pause"
            ? false
            : Boolean(body.isPlaying) && currentParty.started;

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
        [code, nextIsPlaying, positionSec, durationSec, serverNowMs, displayName]
      );
      party = mapPartyRow(res.rows[0]);

      if (action === "play") {
        systemNote = `resumed at ${formatClock(positionSec)}`;
      } else if (action === "pause") {
        systemNote = `paused at ${formatClock(positionSec)}`;
      } else {
        systemNote = `jumped to ${formatClock(positionSec)}`;
      }
    }

    let systemMessage: PartyMessage | null = null;
    if (systemNote) {
      const msgRes = await pool.query(
        `INSERT INTO public.party_messages (party_code, client_id, display_name, body, kind)
         VALUES ($1, $2, $3, $4, 'system')
         RETURNING *`,
        [code, clientId || "system", displayName, systemNote]
      );
      systemMessage = mapMessageRow(msgRes.rows[0]);
    }

    if (progressClientId && party.started && party.positionSec >= 0) {
      await pool.query(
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
           updated_at = now()`,
        [
          progressClientId,
          party.mediaType,
          party.tmdbId,
          party.title,
          party.backdropPath,
          party.posterPath,
          party.season,
          party.episode,
          party.positionSec,
          party.durationSec,
        ]
      );
    }

    await notifyPartyEvent(code, {
      type: "state",
      party,
      participants,
      serverNowMs,
      actorClientId: broadcastActorId,
    });
    if (participants) {
      await notifyPartyEvent(code, { type: "presence", participants });
    }
    if (systemMessage) {
      await notifyPartyEvent(code, {
        type: "message",
        message: systemMessage,
      });
    }

    return NextResponse.json({
      party,
      participants,
      systemMessage,
      serverNowMs,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update party state",
      },
      { status: 500 }
    );
  }
}
