import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { ContactBlock } from "@/components/public/contact-block";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Contact", description: "Contact RBD Farms Resort & Leisure." };

export default async function ContactPage() {
  const settings = await getPublicSettings();
  return (
    <>
      <PageHero eyebrow="Contact" title="Let's plan your visit" description="Send us a message and we'll reply as soon as we can." />
      <div className="container-page py-12">
        <ContactBlock settings={settings} />
      </div>
    </>
  );
}
