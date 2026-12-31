import { SiteIdentityCard } from "@/features/site-identity";
import { OrderingCard } from "@/features/ordering";
import { LostSection, RepoSyncCard, PortfolioExportCard, isLost } from "@/features/publish";

/** Site-level settings: the site's identity (name, metas, page copy), the
 *  section ordering, the repository connection, and the exports. Personal
 *  fields live under Profile; skills under Skills. */
export const SettingsTab = () => (
  <div className="space-y-8">
    {isLost("settings/site.json") ? <LostSection section="settings/site.json" /> : <SiteIdentityCard />}
    {isLost("settings/ordering.json") ? <LostSection section="settings/ordering.json" /> : <OrderingCard />}
    <RepoSyncCard />
    <PortfolioExportCard />
  </div>
);
