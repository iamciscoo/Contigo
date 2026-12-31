import { HomeClient } from "@/components/HomeClient";
import { getHomeCatalog } from "@/lib/tmdb";

export const revalidate = 300;

export default async function HomePage() {
  const catalog = await getHomeCatalog();
  return <HomeClient catalog={catalog} />;
}
