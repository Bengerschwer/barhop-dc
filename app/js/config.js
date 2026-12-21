// City and repository settings. Change these if you launch in another city.
export const CONFIG = {
  city: 'Washington, DC',
  timeZone: 'America/New_York', // happy hour times in the data are in this zone
  center: [38.9072, -77.0369],
  zoom: 13,
  // The editor publishes to this GitHub repository ("owner/name").
  // Leave empty to detect it from the site address (https://owner.github.io/name/).
  repo: '',
  branch: 'main',
  // Live vibe reports from testers (crowd, cover, line, music), stored in a free Supabase project.
  // Setup: docs/vibe-reports.md. Both values are public by design; never put the secret key here.
  // Leave them empty to hide the feature.
  vibe: {
    url: 'https://uqlkiqpudhqlmlyrytaz.supabase.co',       // Project URL, like https://abcdefghijklmnop.supabase.co
    key: 'sb_publishable_wOmqqSyp6-ZnYpUFpP631Q_Xhd9DqyG',       // publishable key, like sb_publishable_...
    radiusM: 200,  // testers must be this close to a bar (in meters) to report it; 0 turns the check off
  },
};
