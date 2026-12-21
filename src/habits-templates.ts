import type { Habit } from './model'

/** A gallery habit: its quote is the line under the name, and the rest seeds the editor. */
export type Template = Pick<Habit, 'name' | 'icon' | 'color'> & { quote: string } & Partial<
    Pick<Habit, 'goal' | 'unit' | 'section' | 'reminder' | 'weekly'>
  >
export const categories = ['Suggested', 'Life', 'Health', 'Sports', 'Mindset'] as const
export type Category = (typeof categories)[number]
// Circle colours sampled from the reference icon grid on the Galaxy A16.
const green = '#97e38b'
const mint = '#80f3cd'
const aqua = '#a0efed'
const rose = '#ff9bac'
const coral = '#ff8585'
const sky = '#7bc4fa'
const yellow = '#fee068'
const lime = '#d7eb63'
const pink = '#f18bec'
const apricot = '#fdb368'
const indigo = '#6e81ed'
/** The editor's icon grid: rows of [emoji, circle colour], scrolled sideways like the reference. */
export const habitIcons: readonly (readonly (readonly [string, string])[])[] = [
  [
    ['🙂', green],
    ['🥛', mint],
    ['🍳', rose],
    ['🍚', sky],
    ['🍌', green],
    ['🥕', yellow],
    ['🍦', pink],
    ['🥦', pink],
    ['🍲', apricot],
  ],
  [
    ['😴', indigo],
    ['🧘', green],
    ['🏃', apricot],
    ['🤸', pink],
    ['💪', apricot],
    ['🚴', green],
    ['🏊', sky],
    ['🏋️', indigo],
    ['🌙', indigo],
  ],
  [
    ['📘', aqua],
    ['✏️', yellow],
    ['📒', coral],
    ['💰', yellow],
    ['📋', sky],
    ['📞', rose],
    ['👍', coral],
    ['📖', sky],
    ['✍️', sky],
  ],
  [
    ['📈', coral],
    ['👔', aqua],
    ['📷', aqua],
    ['👀', lime],
    ['🦷', sky],
    ['🚿', aqua],
    ['🧹', coral],
    ['🛏️', aqua],
    ['☀️', yellow],
  ],
  [
    ['⭐', pink],
    ['📺', coral],
    ['🎮', indigo],
    ['💆', rose],
    ['🚶', green],
    ['⚖️', lime],
    ['🚭', pink],
    ['🙏', pink],
    ['📵', indigo],
  ],
]
export const blankHabit = { name: '', icon: '🙂', color: green, quote: 'Go for it.' }
export const namePlaceholder = 'Daily Check-in'
/** The letter icon's circle colour. */
export const letterColor = '#34bac5'
export const habitUnits = ['Count', 'Cup', 'Times', 'Minutes', 'Pages', 'km']
const t = (
  name: string,
  quote: string,
  icon: string,
  color: string,
  extra: Partial<Template> = {},
): Template => ({ name, quote, icon, color, ...extra })
const checkIn = t('Daily Check-in', 'Try a little harder to be a little better', '🙂', green)
const water = t('Drink water', 'Stay moisturized', '🥛', mint, { goal: 3, unit: 'Cup' })
const breakfast = t('Eat breakfast', 'Life begins after breakfast', '🍳', rose, {
  section: 'Morning',
})
const fruits = t('Eat fruits', 'Stay healthier, stay happier', '🍌', green)
const rise = t('Early to rise', 'Get up and be amazing', '☀️', yellow, { section: 'Morning' })
const bed = t('Early to bed', 'Dream lofty dream', '😴', indigo, { section: 'Night' })
const words = t('Learn new words', 'Small number, big result', '📖', sky)
const meditate = t('Meditate', 'Breathe in, breathe out', '🧘', mint, {
  goal: 10,
  unit: 'Minutes',
})
const read = t('Read', 'A few pages a day', '📚', '#ffb38a', { goal: 20, unit: 'Pages' })
export const templates: Record<Category, readonly Template[]> = {
  Suggested: [checkIn, water, breakfast, fruits, rise, bed, words],
  Life: [
    rise,
    bed,
    breakfast,
    t('Make the bed', 'Start the day with a win', '🛏️', '#ffb38a', { section: 'Morning' }),
    t('Keep a journal', 'Write down your story', '✍️', sky, { section: 'Night' }),
    t('Tidy up', 'A clean room, a clear mind', '🧹', mint),
    t('Call family', 'Stay close to the ones you love', '☎️', rose, { weekly: 1 }),
    t('Save money', 'Little by little', '💰', yellow),
  ],
  Health: [
    water,
    fruits,
    t('Eat vegetables', 'Something green every day', '🥦', green),
    t('Cook at home', 'Know what is on your plate', '🍲', '#ffb38a'),
    t('Stretch', 'Loosen up between tasks', '🙆', '#c39bff', { goal: 3, unit: 'Times' }),
    t('Walk', 'Fresh air, clear head', '🚶', mint, { goal: 30, unit: 'Minutes' }),
  ],
  Sports: [
    t('Run', 'Run for a better life', '🏃', '#ffb38a', { weekly: 3 }),
    t('Exercise', 'Sweat it out', '💪', rose),
    t('Yoga', 'Find your balance', '🧘', '#c39bff'),
    t('Cycle', 'Enjoy the ride', '🚴', sky, { weekly: 2 }),
    t('Swim', 'Just keep swimming', '🏊', mint, { weekly: 2 }),
    t('Push-ups', 'Stronger every day', '🏋️', yellow, { goal: 30, unit: 'Times' }),
  ],
  Mindset: [
    meditate,
    read,
    words,
    t('Gratitude', 'Three good things today', '🙏', yellow, { section: 'Night' }),
    t('Smile', 'Smile at the world', '😄', green),
    t('No phone before bed', 'Unplug and unwind', '📵', indigo, { section: 'Night' }),
    t('Reflect on the day', 'Look back to move forward', '💭', sky, { section: 'Night' }),
  ],
}
/** Every gallery quote once, for the editor's new-quote button. */
export const quotes = [...new Set(categories.flatMap((c) => templates[c].map((t) => t.quote)))]
