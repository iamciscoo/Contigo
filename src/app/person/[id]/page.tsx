import { notFound } from "next/navigation";
import { PersonDetailClient } from "@/components/PersonDetailClient";
import { getPersonDetails } from "@/lib/tmdb";

export const revalidate = 3600;

export default async function PersonDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const personId = Number(id);
  if (!Number.isInteger(personId) || personId <= 0) notFound();

  const person = await getPersonDetails(personId).catch(() => null);
  if (!person) notFound();

  return <PersonDetailClient person={person} />;
}
