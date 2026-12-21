import { describe, expect, it } from 'vitest'
import { parse, parseRepeat, parseTime } from './editor-parse'

// Saturday 12 December 2026, 22:00 local time.
const now = new Date(2026, 11, 12, 22, 0).getTime()
const lists = [
  { id: 'inbox', name: 'Inbox' },
  { id: 'work', name: 'Work' },
  { id: 'shop', name: 'Shopping list' },
]
const p = (text: string) => parse(text, now, lists)

describe('parse', () => {
  it('reads a day and a time and takes them out of the title', () => {
    expect(p('Buy milk tomorrow at 9am')).toMatchObject({
      title: 'Buy milk',
      date: '2026-12-13',
      time: '09:00',
      endTime: null,
    })
    expect(p('tomorrow at 9am Buy milk').title).toBe('Buy milk')
  })
  it('reads today, priority and a tag', () => {
    expect(p('Run today !1 #health')).toEqual({
      title: 'Run',
      date: '2026-12-12',
      time: null,
      endTime: null,
      priority: 3,
      tags: ['health'],
      list: null,
      repeat: null,
      interval: null,
    })
  })
  it('maps priority words and digits, 3 being High in the model', () => {
    expect(p('a !high').priority).toBe(3)
    expect(p('a !2').priority).toBe(2)
    expect(p('a !3').priority).toBe(1)
    expect(p('a !low').priority).toBe(1)
    expect(p('a !0').priority).toBe(0)
    expect(p('a !!!').priority).toBe(3)
    expect(p('Wow!').priority).toBeNull()
  })
  it('keeps several tags, unicode ones included, and skips numbers', () => {
    const r = p('Fix issue #12 #santé #work/urgent #santé')
    expect(r.tags).toEqual(['santé', 'work/urgent'])
    expect(r.title).toBe('Fix issue #12')
  })
  it('moves to an existing list with ^ and never invents one', () => {
    expect(p('Eggs ^shopping list')).toMatchObject({ title: 'Eggs', list: 'shop' })
    expect(p('Report ^work')).toMatchObject({ title: 'Report', list: 'work' })
    expect(p('Report ^nowhere')).toMatchObject({ title: 'Report ^nowhere', list: null })
  })
  it('reads weekdays as the next one ahead', () => {
    expect(p('Gym monday').date).toBe('2026-12-14')
    expect(p('Gym on fri').date).toBe('2026-12-18')
    expect(p('Gym next saturday').date).toBe('2026-12-19')
    expect(p('Gym this saturday').date).toBe('2026-12-12')
    expect(p('Gym next week').date).toBe('2026-12-14')
  })
  it('leaves words that only look like dates', () => {
    expect(p('Call May').date).toBeNull()
    expect(p('Buy sun cream').date).toBeNull()
    expect(p('Weekly report').repeat).toBeNull()
    expect(p('Morning run').time).toBeNull()
    expect(p('Read chapters 2-3')).toMatchObject({ title: 'Read chapters 2-3', time: null })
    expect(p('Buy 2 eggs')).toMatchObject({ title: 'Buy 2 eggs', time: null, date: null })
  })
  it('reads month and day, rolling past dates into next year', () => {
    expect(p('Party dec 25').date).toBe('2026-12-25')
    expect(p('Party on 3rd of January').date).toBe('2027-01-03')
    expect(p('Trip March 2, 2028').date).toBe('2028-03-02')
    expect(p('Tax 2027-04-15').date).toBe('2027-04-15')
    expect(p('Feb 30 thing').date).toBeNull()
  })
  it('reads times in 12 and 24 hour forms', () => {
    expect(p('Call 9:30pm tomorrow').time).toBe('21:30')
    expect(p('Call at 21:00 tomorrow').time).toBe('21:00')
    expect(p('Meeting at 9 tomorrow')).toMatchObject({
      title: 'Meeting',
      time: '09:00',
      date: '2026-12-13',
    })
    expect(p('Meeting at 5 tomorrow').time).toBe('17:00')
    expect(p('Lunch noon monday').time).toBe('12:00')
    expect(p('Run tomorrow morning')).toMatchObject({ title: 'Run', time: '09:00', date: '2026-12-13' })
  })
  it('reads a time range', () => {
    expect(p('Standup 9-10am monday')).toMatchObject({
      title: 'Standup',
      time: '09:00',
      endTime: '10:00',
    })
    expect(p('Lunch 11-1pm')).toMatchObject({ time: '11:00', endTime: '13:00' })
    expect(p('Shift 14:00-15:30')).toMatchObject({ time: '14:00', endTime: '15:30' })
  })
  it('dates a bare time on its next occurrence', () => {
    expect(p('Call at 11pm').date).toBe('2026-12-12')
    expect(p('Call at 8am').date).toBe('2026-12-13')
  })
  it('reads tonight and relative offsets', () => {
    expect(p('Movie tonight')).toMatchObject({ title: 'Movie', date: '2026-12-12', time: '20:00' })
    expect(p('Movie tonight at 11pm')).toMatchObject({ title: 'Movie', time: '23:00' })
    expect(p('Pay in 3 days').date).toBe('2026-12-15')
    expect(p('Pay in a week').date).toBe('2026-12-19')
    expect(p('Check oven in 2 hours')).toMatchObject({
      title: 'Check oven',
      date: '2026-12-13',
      time: '00:00',
    })
    expect(p('Pay day after tomorrow').date).toBe('2026-12-14')
  })
  it('reads repeats and gives them a first date', () => {
    expect(p('Water plants every day')).toMatchObject({
      title: 'Water plants',
      repeat: 'daily',
      date: '2026-12-12',
    })
    expect(p('Standup every weekday')).toMatchObject({ repeat: 'weekdays', date: '2026-12-14' })
    expect(p('Bins every tuesday')).toMatchObject({
      title: 'Bins',
      repeat: 'weekly',
      date: '2026-12-15',
    })
    expect(p('Rent every month')).toMatchObject({ repeat: 'monthly', interval: null })
  })
  it('reads custom repeat intervals', () => {
    expect(p('Water plants every 3 days')).toMatchObject({
      title: 'Water plants',
      repeat: 'daily',
      interval: 3,
      date: '2026-12-12',
    })
    expect(p('Payroll every other week')).toMatchObject({ repeat: 'weekly', interval: 2 })
    expect(p('Dentist every six months')).toMatchObject({ repeat: 'monthly', interval: 6 })
    expect(p('Passport every 10 years')).toMatchObject({ repeat: 'yearly', interval: 10 })
    expect(p('Stretch every 1 day')).toMatchObject({ repeat: 'daily', interval: null })
    expect(p('Nothing every 0 days')).toMatchObject({ repeat: null, title: 'Nothing every 0 days' })
  })
  it('reads a typed repeat for the repeat sheet', () => {
    expect(parseRepeat('every 3 days')).toEqual({ repeat: 'daily', interval: 3 })
    expect(parseRepeat(' 2 Weeks ')).toEqual({ repeat: 'weekly', interval: 2 })
    expect(parseRepeat('every other month')).toEqual({ repeat: 'monthly', interval: 2 })
    expect(parseRepeat('year')).toEqual({ repeat: 'yearly', interval: 1 })
    expect(parseRepeat('monthly')).toEqual({ repeat: 'monthly', interval: 1 })
    expect(parseRepeat('weekdays')).toEqual({ repeat: 'weekdays', interval: 1 })
    expect(parseRepeat('0 days')).toBeNull()
    expect(parseRepeat('soon')).toBeNull()
  })
  it('collapses the spaces recognised words leave', () => {
    expect(p('  Buy   milk  #home  tomorrow ').title).toBe('Buy milk')
  })
})

describe('parseTime', () => {
  it('reads typed times', () => {
    expect(parseTime('9')).toBe('09:00')
    expect(parseTime('9:30pm')).toBe('21:30')
    expect(parseTime('12am')).toBe('00:00')
    expect(parseTime('12pm')).toBe('12:00')
    expect(parseTime('21.15')).toBe('21:15')
    expect(parseTime('noon')).toBe('12:00')
    expect(parseTime('25:00')).toBeNull()
    expect(parseTime('soon')).toBeNull()
  })
})
