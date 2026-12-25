const STEPS = [
  ["Pick a facility", "Swim, stay the night, or plan an event."],
  ["Choose a date and time", "The calendar shows what is still open, live."],
  ["Add your guests", "Your name and mobile number are enough. No account needed."],
  ["Pay the deposit", "Send it by e-wallet or bank and upload the receipt, or ask to pay at the resort."],
  ["Wait for our confirmation", "Our team checks the payment, then confirms your booking."],
  ["Show your voucher", "We scan the QR code at the gate and you're in."],
];

export function HowToBookSteps() {
  return (
    <ol className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
      {STEPS.map(([title, text], i) => (
        <li key={title} className="flex gap-5 border-t border-line py-6">
          <span className="font-display text-3xl leading-none text-gold" aria-hidden="true">{i + 1}</span>
          <div>
            <h3 className="font-sans text-lg font-semibold text-forest">{title}</h3>
            <p className="mt-1 leading-relaxed text-slate">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
