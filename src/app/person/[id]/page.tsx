import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PersonDetailClient } from "@/components/PersonDetailClient";
import {
  buildMediaSlug,
  buildPersonHref,
  parseMediaIdParam,
} from "@/lib/media-slug";
import { getPersonDetails } from "@/lib/tmdb";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const personId = parseMediaIdParam(id);
  if (!personId) return {};
  const person = await getPersonDetails(personId).catch(() => null);
  if (!person) return {};
  return {
    title: `${person.name} | Contigo`,
    description:
      person.biography?.slice(0, 160) ||
      `Explore movies and shows featuring ${person.name} on Contigo.`,
  };
}

export default async function PersonDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const personId = parseMediaIdParam(id);
  if (!personId) notFound();

  const person = await getPersonDetails(personId).catch(() => null);
  if (!person) notFound();

  const canonicalSlug = buildMediaSlug(personId, person.name);
  if (id !== canonicalSlug) {
    redirect(buildPersonHref(personId, person.name));
  }

  return <PersonDetailClient person={person} />;
}
