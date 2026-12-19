import { CalendarDays, CheckCircle2, CreditCard, Search, Upload, Waves } from "lucide-react";

const STEPS = [
  { icon: Search, title: "Choose your pool", text: "Compare pools by size, capacity and price." },
  { icon: CalendarDays, title: "Pick a date", text: "Check live availability and choose an open date and period." },
  { icon: CreditCard, title: "Enter your details", text: "Tell us who's coming and choose how you'll pay." },
  { icon: Upload, title: "Pay the reservation fee", text: "Send via GCash and upload your proof of payment." },
  { icon: CheckCircle2, title: "Get confirmed", text: "We verify your payment and confirm your booking." },
  { icon: Waves, title: "Enjoy your day", text: "Settle any balance at the resort and dive in." },
];

export function HowToBookSteps() {
  return (
    <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {STEPS.map((step, i) => (
        <li key={step.title} className="relative rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-soft">
          <span className="absolute right-5 top-5 font-display text-4xl font-bold text-pale" aria-hidden="true">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="grid size-12 place-items-center rounded-2xl bg-royal text-white">
            <step.icon className="size-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 font-sans text-lg font-semibold text-navy">
            <span className="sr-only">Step {i + 1}: </span>
            {step.title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}
