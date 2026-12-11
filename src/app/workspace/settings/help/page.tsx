import type { Metadata } from "next";
import { HelpContent } from "./help-content";

export const metadata: Metadata = {
  title: "Help",
  description: "Help and frequently asked questions for coursefile.ai",
};

export default function HelpPage() {
  return <HelpContent />;
}
