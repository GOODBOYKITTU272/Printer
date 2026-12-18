export type DaySlot = "morning" | "lunch" | "afternoon" | "evening" | "night";

export interface TimeGreeting {
  slot: DaySlot;
  subject: string;
  headline: string;
  message: string;
}

export function getOfficeHour(
  date: Date = new Date(),
  timeZone: string = process.env.OFFICE_TIMEZONE || "Asia/Kolkata"
): number {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hour12: false,
  }).format(date);
  const parsed = Number(formatted);
  return parsed === 24 ? 0 : parsed;
}

export function getDaySlot(hour: number): DaySlot {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

function extractFirstName(nameOrEmail: string): string {
  const cleaned = nameOrEmail.trim();
  if (!cleaned) return "there";
  if (cleaned.includes("@")) {
    const local = cleaned.split("@")[0].split(".")[0];
    return local.charAt(0).toUpperCase() + local.slice(1);
  }
  return cleaned.split(/\s+/)[0];
}

export function getTimeBasedPrintMessage(
  nameOrEmail: string,
  printerName: string,
  date: Date = new Date(),
  seed: number = date.getMinutes()
): TimeGreeting {
  const firstName = extractFirstName(nameOrEmail);
  const hour = getOfficeHour(date);
  const slot = getDaySlot(hour);

  const bank: Record<DaySlot, Array<Omit<TimeGreeting, "slot">>> = {
    morning: [
      {
        subject: `Morning print ready for ${firstName} — ${printerName}`,
        headline: `Good morning, ${firstName}`,
        message: `Your pages have finished printing and are ready to collect at ${printerName}.`,
      },
      {
        subject: `Print ready for pickup, ${firstName} (${printerName})`,
        headline: `Ready for pickup, ${firstName}`,
        message: `Your document is printed and stacked at ${printerName}.`,
      },
    ],
    lunch: [
      {
        subject: `Lunchtime print ready for ${firstName} — ${printerName}`,
        headline: `Ready before lunch, ${firstName}`,
        message: `Your pages finished printing at ${printerName}. Pick them up on your way out.`,
      },
      {
        subject: `Lunch-hour pickup ready, ${firstName} (${printerName})`,
        headline: `Print completed, ${firstName}`,
        message: `Your document is printed and waiting at ${printerName}.`,
      },
    ],
    afternoon: [
      {
        subject: `Afternoon print ready for ${firstName} — ${printerName}`,
        headline: `Good afternoon, ${firstName}`,
        message: `Your printout is complete and ready to collect at ${printerName}.`,
      },
      {
        subject: `Print ready at ${printerName} for ${firstName}`,
        headline: `Ready at ${printerName}, ${firstName}`,
        message: `Your document has finished printing and is waiting at ${printerName}.`,
      },
    ],
    evening: [
      {
        subject: `Evening print ready for ${firstName} — ${printerName}`,
        headline: `Ready for pickup, ${firstName}`,
        message: `Your pages are printed and waiting at ${printerName} before you head out.`,
      },
      {
        subject: `Print completed at ${printerName} for ${firstName}`,
        headline: `Print ready, ${firstName}`,
        message: `Your document finished printing at ${printerName}.`,
      },
    ],
    night: [
      {
        subject: `Late-shift print ready for ${firstName} (${printerName})`,
        headline: `Print ready, ${firstName}`,
        message: `Your printout is complete and waiting cleanly at ${printerName}.`,
      },
    ],
  };

  const choices = bank[slot];
  const picked = choices[Math.abs(seed) % choices.length];
  return { slot, ...picked };
}
