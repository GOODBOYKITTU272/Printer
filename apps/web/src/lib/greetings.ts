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
        subject: `☕ Good morning, ${firstName}! Your print is ready at ${printerName}`,
        headline: `Good morning, ${firstName}!`,
        message: `Fresh off the press — grab your morning coffee and pick up your pages from ${printerName}.`,
      },
      {
        subject: `☀️ Morning print ready, ${firstName} — ${printerName}`,
        headline: `Starting strong, ${firstName}!`,
        message: `Your printout is stacked and ready at ${printerName}. Have an awesome morning!`,
      },
    ],
    lunch: [
      {
        subject: `🍱 Lunchtime pickup, ${firstName}! Print ready at ${printerName}`,
        headline: `Happy lunch break, ${firstName}!`,
        message: `Quick stop before lunch — your pages are printed and waiting at ${printerName}.`,
      },
      {
        subject: `😋 Faster than lunch delivery, ${firstName} — ${printerName}`,
        headline: `Lunchtime victory, ${firstName}!`,
        message: `Your document finished printing at ${printerName}. Grab it whenever you head out!`,
      },
    ],
    afternoon: [
      {
        subject: `⚡ Afternoon pickup, ${firstName}! Ready at ${printerName}`,
        headline: `Quick stretch break, ${firstName}!`,
        message: `Your crisp pages just landed at ${printerName} — ready whenever you are.`,
      },
      {
        subject: `✨ Print ready at ${printerName}, ${firstName}!`,
        headline: `Looking sharp, ${firstName}!`,
        message: `All printed and waiting for you at ${printerName}. Keep crushing the afternoon!`,
      },
    ],
    evening: [
      {
        subject: `🌆 Evening print ready, ${firstName} — ${printerName}`,
        headline: `Smooth finish, ${firstName}!`,
        message: `One less thing before wrap-up — your pages are ready to collect at ${printerName}.`,
      },
      {
        subject: `🎉 Ready for pickup, ${firstName} at ${printerName}`,
        headline: `Almost wrap-up time, ${firstName}!`,
        message: `Your printout is waiting at ${printerName}. Grab it before heading out for the day!`,
      },
    ],
    night: [
      {
        subject: `🦉 Late-night print ready, ${firstName}! (${printerName})`,
        headline: `Still going strong, ${firstName}!`,
        message: `Respect the late-night hustle — your printout is waiting neatly at ${printerName}.`,
      },
    ],
  };

  const choices = bank[slot];
  const picked = choices[Math.abs(seed) % choices.length];
  return { slot, ...picked };
}
