export const APP_NAME = 'Ark';
export const APP_SLOGAN = "Noé's Ark for the offline age";
export const APP_TAGLINE = 'Maps. Knowledge. Notes. AI. Offline.';

export const SAFETY_COPY = {
  medical:
    'Offline reference only. Ark is not a medical device and does not diagnose, treat, cure, or prevent any medical condition. Consult a qualified healthcare professional for medical advice, diagnosis, or treatment.',
  foraging: 'Do not eat wild plants or mushrooms based only on this app.',
  ai: 'Offline AI can be wrong. Verify critical survival/medical information.',
  disaster:
    'Guidance varies by region and event type. Follow local emergency instructions when available.',
  safety: 'This guide teaches avoidance and de-escalation, not combat or guaranteed protection.',
  food: 'Follow local food-safety regulations. When in doubt, discard questionable food.',
};

export const APP_DIRECTORIES = [
  'content',
  'maps',
  'models',
  'imports',
  'backups',
  'tracks',
  'cache',
] as const;

export type AppDirectory = (typeof APP_DIRECTORIES)[number];
