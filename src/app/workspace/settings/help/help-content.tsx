"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, FileText, HardDrive, MessageSquare, CreditCard, Bot, Mail } from "lucide-react";
import { cn } from "@/lib/utils";

interface FaqItem {
  question: string;
  icon: React.ReactNode;
  answer: React.ReactNode;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: "How to generate coursefiles",
    icon: <FileText className="h-5 w-5" />,
    answer: (
      <ol className="list-decimal pl-5 space-y-2 text-sm">
        <li>Upload your Table 4 document (Word .docx, Excel .xlsx/.xlsm, or PDF) in the workspace.</li>
        <li>JARVIS will extract course information and validate completeness.</li>
        <li>Review the extracted data and confirm generation.</li>
        <li>The system generates 7 course documents with quality scoring.</li>
        <li>Download from Google Drive (if connected) or directly from the app.</li>
      </ol>
    ),
  },
  {
    question: "How to connect Google Drive",
    icon: <HardDrive className="h-5 w-5" />,
    answer: (
      <div className="space-y-2 text-sm">
        <p>
          If Google Drive is not yet connected, go to{" "}
          <a href="/workspace/settings/drive" className="text-[var(--md-sys-color-primary)] underline">
            Settings &rarr; Drive
          </a>{" "}
          and click <strong>Connect Google Drive</strong>.
        </p>
        <p>Sign in with your Google account and grant access. Generated coursefiles will be uploaded to a dedicated folder in your Drive.</p>
      </div>
    ),
  },
  {
    question: "How to connect WhatsApp",
    icon: <MessageSquare className="h-5 w-5" />,
    answer: (
      <div className="space-y-2 text-sm">
        <p>
          Go to{" "}
          <a href="/workspace/settings/whatsapp" className="text-[var(--md-sys-color-primary)] underline">
            Settings &rarr; WhatsApp
          </a>{" "}
          and enter your phone number.
        </p>
        <p>You will receive a pairing code on your phone. Enter it to link your WhatsApp account. Once connected, you can interact with JARVIS via WhatsApp messages.</p>
      </div>
    ),
  },
  {
    question: "How to upgrade your plan",
    icon: <CreditCard className="h-5 w-5" />,
    answer: (
      <div className="space-y-2 text-sm">
        <p>
          Go to{" "}
          <a href="/workspace/settings/subscription" className="text-[var(--md-sys-color-primary)] underline">
            Settings &rarr; Subscription
          </a>{" "}
          and click <strong>Upgrade</strong>.
        </p>
        <p>Choose between Free, Basic, and Pro tiers. Higher tiers include more generations per month, better quality targets, and additional features like WhatsApp and Google Drive delivery.</p>
      </div>
    ),
  },
  {
    question: "How to use JARVIS",
    icon: <Bot className="h-5 w-5" />,
    answer: (
      <div className="space-y-2 text-sm">
        <p>JARVIS is your AI coursefile assistant. Access it by:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Clicking <strong>JARVIS</strong> in the navigation sidebar.</li>
          <li>Using the floating chat button in the bottom-right corner.</li>
          <li>Sending a WhatsApp message (if connected).</li>
        </ul>
        <p>Upload your Table 4 and JARVIS will guide you through generating all 7 course documents.</p>
      </div>
    ),
  },
  {
    question: "Contact support",
    icon: <Mail className="h-5 w-5" />,
    answer: (
      <div className="space-y-2 text-sm">
        <p>
          For help, feature requests, or bug reports, email us at{" "}
          <a href="mailto:admin@coursefile.ai" className="text-[var(--md-sys-color-primary)] underline">
            admin@coursefile.ai
          </a>
          .
        </p>
        <p>Please include your institution name and a description of the issue.</p>
      </div>
    ),
  },
];

function FaqAccordion({ item }: { item: FaqItem }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors",
          "hover:bg-[var(--md-sys-color-surface-container-high)] rounded-xl",
          open && "rounded-b-none",
        )}
      >
        <span className="text-[var(--md-sys-color-on-surface-variant)]">{item.icon}</span>
        <span className="flex-1 text-[var(--md-sys-color-on-surface)]">{item.question}</span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-[var(--md-sys-color-on-surface-variant)]" />
        ) : (
          <ChevronRight className="h-4 w-4 text-[var(--md-sys-color-on-surface-variant)]" />
        )}
      </button>
      {open && (
        <div className="border-t border-[var(--md-sys-color-outline-variant)] px-4 py-3 text-[var(--md-sys-color-on-surface-variant)]">
          {item.answer}
        </div>
      )}
    </div>
  );
}

export function HelpContent() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--md-sys-color-on-surface)]">Help & FAQ</h1>
        <p className="mt-1 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          Quick answers to common questions about using coursefile.ai.
        </p>
      </div>

      <div className="space-y-3">
        {FAQ_ITEMS.map((item) => (
          <FaqAccordion key={item.question} item={item} />
        ))}
      </div>
    </div>
  );
}
