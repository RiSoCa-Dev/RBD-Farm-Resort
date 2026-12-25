import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { SiteShell } from "@/components/public/site-shell";
import { getPublicSettings } from "@/lib/settings";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const settings = await getPublicSettings();
  return (
    <SiteShell header={<SiteHeader name={settings.name} logoUrl={settings.logoUrl} />} footer={<SiteFooter settings={settings} />}>
      {children}
    </SiteShell>
  );
}
