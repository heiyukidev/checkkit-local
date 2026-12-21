import { blankTask, day, type Data, type Model } from './model'
const lessons = [
  [
    'Getting Started',
    [
      [
        '✅ Create tasks, free up your mind',
        'Tap + to capture a task. Add a description, checklist or date.',
      ],
      [
        '🔔 Stay on track with reminders',
        'Give a task a time, then choose when to receive a reminder.',
      ],
      [
        '📋 Use lists to manage tasks',
        'Open the menu and tap Add to separate work from personal tasks.',
      ],
    ],
  ],
  [
    'Key Features',
    [
      [
        '📅 Calendar: Check your schedule',
        'Select a date or swipe between weeks to see scheduled tasks.',
      ],
      [
        '🎯 Eisenhower Matrix: Prioritize tasks',
        'Turn on the matrix in Settings → Tab Bar to organize tasks by urgency and importance.',
      ],
      ['🍅 Pomo: Beat procrastination', 'Open Focus and tap Start for a distraction-free session.'],
      ['⏰ Habit: Visualize your efforts', 'Pick a habit from the gallery and check in each day.'],
      ['⏳ Countdown: Important moments', 'Add a date to count down to a special day.'],
      ['✨ More amazing features', 'Open Settings to choose a theme and customize your tabs.'],
    ],
  ],
  [
    'Explore More',
    [
      ['🏷️ Organize with tags', 'Type # followed by a tag name in the task title.'],
      ['📱 Work offline', 'Your lists and tasks stay on this device. Export a copy from Settings.'],
      ['💡 Plan your day', 'Open Today to see overdue work and tasks due today.'],
    ],
  ],
] as const
export function fresh(now: number): Data {
  return {
    version: 1,
    onboarded: false,
    tasks: lessons.flatMap(([section, items], i) =>
      items.map(([title, notes], j) => ({
        ...blankTask(now - i * 10 - j, 'welcome'),
        id: 'welcome-' + i + '-' + j,
        section,
        title,
        notes,
      })),
    ),
    lists: [
      { id: 'inbox', name: 'Inbox', icon: '', color: '#4772fa', sections: [] },
      { id: 'work', name: 'Work', icon: '💼', color: '#4772fa', sections: [] },
      { id: 'personal', name: 'Personal', icon: '🏠', color: '#4772fa', sections: [] },
      {
        id: 'welcome',
        name: 'Welcome',
        icon: '👋',
        color: '#4772fa',
        sections: lessons.map(([name]) => name),
      },
    ],
    tags: [],
    habits: [],
    timer: { mode: 'pomo', duration: 1500, elapsed: 0, started: null, label: 'Focus', history: [] },
    countdowns: [],
    prefs: {
      name: 'Checkkit',
      theme: 'dark',
      accent: '#4772fa',
      tabs: ['tasks', 'calendar', 'focus', 'habits', 'settings'],
      weekStart: 0,
      showCompleted: true,
      showHabit: true,
      time24: false,
    },
  }
}
export function initial(data: Data, now: number): Model {
  return {
    data,
    now,
    dark: true,
    tab: 'tasks',
    list: data.lists.some((l) => l.id === 'welcome' && !l.archived) ? 'welcome' : 'inbox',
    date: day(now),
    drawer: false,
    editor: null,
    quick: false,
    panel: '',
    fields: {},
    collapsed: [],
    error: '',
    width: 411,
    height: 802,
  }
}
