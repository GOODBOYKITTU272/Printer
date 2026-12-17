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
        subject: `☕ Fresh off the press, ${firstName}! Print ready at ${printerName}`,
        headline: `Good morning, ${firstName}!`,
        message: `Grab your morning coffee or chai and swing by ${printerName} — your crisp pages are warm and waiting!`,
      },
      {
        subject: `☀️ Morning momentum, ${firstName}! Ready at ${printerName}`,
        headline: `Rise & shine, ${firstName}!`,
        message: `Starting the day productive already? Your printout is neatly stacked at ${printerName}.`,
      },
    ],
    lunch: [
      {
        subject: `🍱 Lunch-break rescue, ${firstName}! Print ready at ${printerName}`,
        headline: `Happy lunch hour, ${firstName}!`,
        message: `Quick mission before your biryani or lunch box gets cold — your pages are ready at ${printerName}!`,
      },
      {
        subject: `😋 Quick pickup before lunch, ${firstName} — ${printerName}`,
        headline: `Lunchtime victory, ${firstName}!`,
        message: `Printed faster than your food delivery! Grab your sheets from ${printerName} and enjoy your break.`,
      },
    ],
    afternoon: [
      {
        subject: `⚡ Afternoon boost, ${firstName}! Print ready at ${printerName}`,
        headline: `Beat the slump, ${firstName}!`,
        message: `Consider this your excuse to stretch your legs — your printout is waiting at ${printerName}!`,
      },
      {
        subject: `✨ Crisp afternoon print ready at ${printerName}!`,
        headline: `Looking sharp, ${firstName}!`,
        message: `Your pages just landed at ${printerName}. Go grab them and keep crushing the afternoon!`,
      },
    ],
    evening: [
      {
        subject: `🌆 Evening win, ${firstName}! Print ready at ${printerName}`,
        headline: `Almost wrap-up time, ${firstName}!`,
        message: `One less thing on your plate before logging off — your printout is waiting at ${printerName}!`,
      },
      {
        subject: `🎉 Smooth finish, ${firstName}! Pick up at ${printerName}`,
        headline: `Evening hustle paying off, ${firstName}!`,
        message: `Your pages are ready at ${printerName}. Grab them before heading home!`,
      },
    ],
    night: [
      {
        subject: `🦉 Night-owl print ready, ${firstName}! (${printerName})`,
        headline: `Burning the midnight oil, ${firstName}?`,
        message: `Respect the hustle! Your printout is waiting quietly at ${printerName}.`,
      },
    ],
  };

  const choices = bank[slot];
  const picked = choices[Math.abs(seed) % choices.length];
  return { slot, ...picked };
}
