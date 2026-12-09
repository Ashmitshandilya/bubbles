import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Article } from "../Article";
import { TOPICS, findTopic, learnRobots, reviewedSlugs } from "../topics";

export const generateStaticParams = async () => TOPICS.map((t) => ({ topic: t.slug }));
export const dynamicParams = false;
// Asked again every five minutes, so marking a page reviewed in the admin console opens it without a new build.
export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const { topic: slug } = await params;
  const topic = findTopic(slug);
  if (!topic) return {};
  const reviewed = (await reviewedSlugs()).includes(slug);
  return {
    title: `${topic.title} | Bubbles`,
    description: topic.lead.slice(0, 160),
    alternates: { canonical: `/learn/${slug}` },
    robots: learnRobots(reviewed),
  };
}

export default async function LearnTopicPage({ params }: { params: Promise<{ topic: string }> }) {
  const { topic: slug } = await params;
  const topic = findTopic(slug);
  if (!topic) notFound();
  return <Article topic={topic} />;
}
