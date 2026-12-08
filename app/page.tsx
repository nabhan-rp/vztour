import { VzTourApp } from '@/components/VzTourApp';
import { FALLBACK_RSS_ITEMS } from '@/lib/seed-data';
import {
  getAnalyticsSnapshotPersistent,
  listArticlesPersistent,
  listDestinationsPersistent,
  listOsmContributionsPersistent,
} from '@/lib/tour-repository';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [destinationsRes, articlesRes, contributionsRes, analytics] = await Promise.all([
    listDestinationsPersistent(),
    listArticlesPersistent(),
    listOsmContributionsPersistent(),
    getAnalyticsSnapshotPersistent(),
  ]);

  return (
    <VzTourApp
      initialDestinations={destinationsRes.items}
      initialArticles={articlesRes.items}
      initialRssItems={FALLBACK_RSS_ITEMS}
      initialContributions={contributionsRes.items}
      initialAnalytics={analytics}
    />
  );
}
