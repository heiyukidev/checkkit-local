# Checkkit

Checkkit is a local organizer for Android and iOS. The app uses Expo and React Native with Uniwind. Effect UI produces one component tree for the native renderer and headless tests. The SQLite database belongs to the installation. Tasks, habits and attachments work offline without sign-in or sync. This source snapshot has no linked Expo project. Over-the-air updates are disabled.

## Development

Use Node 22.22.3 or later and run `npm ci`. Start an iOS simulator with `npx expo run:ios` or an Android development build with `npx expo run:android`. Once the native build is installed, run `npm start -- --offline` to work without Expo's network services. The development client still needs Metro to load JavaScript. A build with an embedded bundle can start without Metro.

The first run lets you select features, lists and a theme. Open Settings → Tab Bar to change the selection later. Type `Buy milk tomorrow at 9am` to create a timed task or `Book tickets today !1 #travel` to set priority and a tag.

## Verification

Run `npm run typecheck` and `npm test`. The app tests mount the component on the Effect UI test host. The storage tests reopen a file-backed SQLite database in a new connection. Run `npx expo export --platform android --platform ios` to check bundling.

## Data

Settings → Export data saves a .checkkit backup containing the notebook and available attachments. Keep this unencrypted file private. Settings → Restore backup replaces the current notebook after confirmation and validation. Export a copy first to keep the current notebook. Erase all data removes local entries, attachment copies and pending notifications. Backups saved elsewhere remain under your control.

## Quick entry and widgets

Type a task title and tap the arrow to save. Checkkit dictation is disabled in this build, including when you open quick entry from a widget. Runtime 1.1.1 still includes the native speech module and permission declarations. Checkkit does not request microphone access or start recognition.

Add **Add task** or **Today** from the system widget picker. The first opens a blank Inbox draft. The second opens the Today list. A widget tap leaves an open editor or panel in place. To test, open each from a cold launch, repeat while the app is in the background, and check that an active draft survives another tap. The widgets show no task details.

## Local controls

Swipe a task about a third of the way across its row, right for Done and Pin or left for Move, Delete and Date. Release before 30% and the row springs closed. Once the row starts moving sideways, your thumb can drift up or down without scrolling the list. Slide back to the starting point to cancel. Lift your thumb to scroll again. Delete sends the task to Trash and offers Undo. A full swipe right completes the task. A full swipe left opens quick scheduling. Choose Pick Date to open the calendar.

Pull right from the left edge to open the sidebar, or left across the open sidebar to close it. Move at least 30% of the sidebar’s width in either direction. Once the sidebar starts moving, you can drift up or down without scrolling. Slide back below 30% before lifting your thumb to cancel.

Hold Tasks to jump to Today or Inbox. Hold Calendar to switch layouts. In Calendar List, pull down on the dates or tap the weekday names to see a whole month. Hold a date to start a task for that day.

Swipe left on a habit for Record and Skip. You can also skip or unskip the day from Habit actions. Swipe up from the progress arrow for history, then swipe across the grid to change months.

Open the drawer and tap Customize lists to manage lists, smart list visibility, filters and tags. Select a color when creating or editing a list to change its calendar tint.

Each list remembers its layout, background, grouping and sort order. Use the list menu to switch between List and Kanban, or choose View Type when editing a list. Existing notebooks keep their previous display choices until you change each list.

Tap the arrow beside a parent task to collapse or expand its subtasks. A dated child can appear in Today even when its parent is due another day.

Archiving a list keeps its tasks in the notebook and removes them from active views, search and the reminder schedule. Open Customize lists → Lists and tap Restore beside the list to bring back its tasks and future reminders. Trash remains accessible while the list is archived.

Hold and drag a task title to reorder it within its section using the default sort and compact rows. Release a hold without moving to select the task. Tap more rows or a section header to extend the selection. Use More for task actions. “Won't Do” skips one occurrence and keeps the next repetition. On the day and week timelines, hold a task and drag to change its time in 15-minute steps. Week view also supports dragging between days.

Open Settings → Sounds & Notifications to check notification access. Tap **Test reminder** to send a local notification immediately without creating a task. This checks notification display. To check timing, add a task such as “Check oven in 3 minutes” and put Checkkit in the background.

On Android, **Allow exact alarms** opens the system settings for more precise timing. Without this access, reminders can arrive late. Android removes exact alarms when you revoke access. Reopen Checkkit after changing access so it can re-register future reminders. Checkkit cannot recover a reminder whose time has already passed.

Constant Reminder adds reminders 5, 10 and 15 minutes after the selected time, stopping at midnight or when the habit reaches its goal. The operating system limits scheduled notifications. Checkkit refreshes its calendar of upcoming alerts when it opens. The optional habit log prompt lets you confirm the amount and add a note before saving.

Focus → menu → Focus sounds offers white or brown noise during a session in the foreground. The app generates these loops on the device. Focus sounds use no microphone or streaming service.
