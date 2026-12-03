import { randomUUID } from 'crypto'
import { addDays, format, parseISO } from 'date-fns'
import { PlatformExportFormat } from '../model'
import { WorkEntry } from '../model/work-entry.model'
import { RepliconApi } from './replicon-api'

const USER_URI = /urn:replicon-tenant:[^:"]+:user:[0-9]+/
const TIME_ENTRY_URI = /urn:replicon-tenant:[^:"]+:time-entry:[0-9a-zA-Z-]+/
const PROJECT_TIME = /time-entry-metadata-key:(project|task)"/
const TIMESHEET_STATUS_WAITING = /:waiting$/
const TIMESHEET_STATUS_APPROVED = /:approved$/

interface RepliconDate {
  year: number
  month: number
  day: number
}

interface Timesheet {
  uri: string
  statusUri?: string
  start?: string
  end?: string
  days: string[]
}

interface RepliconDateRange {
  startDate?: RepliconDate
  endDate?: RepliconDate
}

const toRepliconDate = (isoDay: string): RepliconDate => {
  const [year, month, day] = isoDay.split('-').map(Number)
  return { year, month, day }
}

const fromRepliconDate = (d: RepliconDate) =>
  `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`

function consecutiveRanges(days: string[]): [string, string][] {
  const ranges: [string, string][] = []
  for (const day of [...days].sort()) {
    const last = ranges[ranges.length - 1]
    if (last && format(addDays(parseISO(last[1]), 1), 'yyyy-MM-dd') === day) {
      last[1] = day
    } else {
      ranges.push([day, day])
    }
  }
  return ranges
}

function timeEntryParameters(
  tenant: string,
  userUri: string,
  day: string,
  work: WorkEntry,
  extensionFieldValues: unknown[] = [],
  billability?: TaskBillability,
): unknown {
  if (!work.projectUri) {
    throw new Error(
      `The Replicon project of "${work.projectName}" is unknown. Please import the Replicon tasks ` +
        'again, so zedd knows the projects of the tasks.',
    )
  }
  const totalMinutes = Math.round(work.hours * 60)
  const customMetadata: unknown[] = [
    { keyUri: 'urn:replicon:time-entry-metadata-key:project', value: { uri: work.projectUri } },
    {
      keyUri: 'urn:replicon:time-entry-metadata-key:task',
      value: { uri: `urn:replicon-tenant:${tenant}:task:${work.taskIntId}` },
    },
  ]
  if (work.taskActivityUri) {
    customMetadata.push({
      keyUri: 'urn:replicon:time-entry-metadata-key:activity',
      value: { uri: work.taskActivityUri },
    })
  }
  if (billability) {
    customMetadata.push({
      keyUri: 'urn:replicon:time-entry-metadata-key:is-billable',
      value: { bool: billability.billable },
    })
    if (billability.rateUri) {
      customMetadata.push({
        keyUri: 'urn:replicon:time-entry-metadata-key:billing-rate',
        value: { uri: billability.rateUri },
      })
    }
  }
  if (work.comment) {
    customMetadata.push({
      keyUri: 'urn:replicon:time-entry-metadata-key:comments',
      value: { text: work.comment },
    })
  }
  return {
    timeEntry: {
      target: { parameterCorrelationId: randomUUID() },
      user: { uri: userUri },
      entryDate: toRepliconDate(day),
      timeAllocationTypeUris: [
        'urn:replicon:time-allocation-type:attendance',
        'urn:replicon:time-allocation-type:project',
      ],
      interval: {
        hours: {
          hours: Math.floor(totalMinutes / 60),
          minutes: totalMinutes % 60,
          seconds: 0,
          milliseconds: 0,
          microseconds: 0,
        },
        timePair: null,
      },
      customMetadata,
      extensionFieldValues,
    },
    unitOfWorkId: randomUUID(),
  }
}

async function getTimesheetOwner(api: RepliconApi, timesheetUri: string): Promise<string> {
  const owner = await api.request('TimesheetService1.svc/GetTimesheetOwner', { timesheetUri })
  const userUri = USER_URI.exec(JSON.stringify(owner))?.[0]
  if (!userUri) {
    throw new Error('Could not find the owner of the Replicon timesheet ' + timesheetUri)
  }
  return userUri
}

const isRepliconDate = (d: unknown): d is RepliconDate =>
  typeof (d as RepliconDate)?.year === 'number' &&
  typeof (d as RepliconDate)?.month === 'number' &&
  typeof (d as RepliconDate)?.day === 'number'

async function getTimesheetForDay(
  api: RepliconApi,
  userUri: string,
  day: string,
): Promise<Omit<Timesheet, 'days'>> {
  const details = await api.request('TimesheetService1.svc/GetTimesheetDetailsForDate', {
    userUri,
    date: toRepliconDate(day),
    timesheetGetOptionUri: null,
  })
  const uri: string | undefined = details?.timesheet?.uri
  if (!uri) throw new Error('No Replicon timesheet found for ' + day)
  let range: RepliconDateRange | undefined = details.timesheet.dateRange
  if (!isRepliconDate(range?.startDate) || !isRepliconDate(range?.endDate)) {
    range = await api
      .request('TimesheetService1.svc/GetTimesheetDetails', { timesheetUri: uri })
      .then((d) => d?.dateRange)
      .catch((e) => console.warn('Could not get the period of the timesheet ' + uri, e))
  }
  const known = isRepliconDate(range?.startDate) && isRepliconDate(range?.endDate)
  return {
    uri,
    statusUri: details.timesheet.statusUri as string | undefined,
    start: known ? fromRepliconDate(range!.startDate!) : undefined,
    end: known ? fromRepliconDate(range!.endDate!) : undefined,
  }
}

const ADJUSTMENT_COMMENT = 'Adjustment of hours'
const COMMENT_REQUIRED = /comment is required/i
const SERVER_ERROR = /\(HTTP 5\d\d\)/
const SUBMIT_RETRY_DELAYS_MS = [2_000, 5_000, 10_000]

async function reopen(api: RepliconApi, timesheet: Timesheet) {
  await api.request('TimesheetApprovalService1.svc/Reopen', {
    timesheetUri: timesheet.uri,
    unitOfWorkId: randomUUID(),
    comments: ADJUSTMENT_COMMENT,
  })
}

interface ExtensionFieldValue {
  definition?: { uri?: string; displayText?: string; name?: string }
  tag?: { uri?: string } | null
  textValue?: string | null
  numericValue?: number | null
}

const WORK_LOCATION = /location|standort|arbeitsort|einsatzort/i
const WORK_LOCATION_LOOKBACK_DAYS = 56

function workLocationFields(entry: { extensionFieldValues?: ExtensionFieldValue[] }) {
  return (entry.extensionFieldValues ?? [])
    .filter(
      (field) => field.definition?.uri && WORK_LOCATION.test(JSON.stringify(field.definition)),
    )
    .filter((field) => field.tag?.uri || field.textValue || field.numericValue != null)
    .map((field) => ({
      definition: { uri: field.definition!.uri },
      ...(field.tag?.uri ? { tag: { uri: field.tag.uri } } : {}),
      ...(field.textValue ? { textValue: field.textValue } : {}),
      ...(field.numericValue != null ? { numericValue: field.numericValue } : {}),
    }))
}

async function getWorkLocations(api: RepliconApi, userUri: string, days: string[]) {
  const sorted = [...days].sort()
  const start = format(addDays(parseISO(sorted[0]), -WORK_LOCATION_LOOKBACK_DAYS), 'yyyy-MM-dd')
  const entries = (await getTimeEntries(api, userUri, start, sorted[sorted.length - 1]))
    .filter((entry) => entry.entryDate && workLocationFields(entry).length > 0)
    .sort((a, b) => fromRepliconDate(a.entryDate!).localeCompare(fromRepliconDate(b.entryDate!)))
  const locations = new Map<string, unknown[]>()
  for (const day of sorted) {
    const entry =
      entries.find((e) => fromRepliconDate(e.entryDate!) === day) ??
      [...entries].reverse().find((e) => fromRepliconDate(e.entryDate!) < day)
    if (!entry) {
      throw new Error(
        `No work location found for ${day}. Please enter one entry with its work location by hand ` +
          'in Replicon first; zedd takes the work location over from there.',
      )
    }
    locations.set(day, workLocationFields(entry))
  }
  return locations
}

async function getTimeEntries(api: RepliconApi, userUri: string, start: string, end: string) {
  const entries = await api.request('TimeEntryService3.svc/GetTimeEntriesForUserAndDateRange', {
    user: { uri: userUri },
    dateRange: { startDate: toRepliconDate(start), endDate: toRepliconDate(end) },
    asOf: null,
  })
  return (Array.isArray(entries) ? entries : []) as TimeEntry[]
}

interface TimeEntry {
  uri?: string
  entryDate?: RepliconDate
  extensionFieldValues?: ExtensionFieldValue[]
  customMetadata?: {
    keyUri?: string
    value?: { uri?: string; text?: string; bool?: boolean } | null
  }[]
  interval?: { hours?: { hours?: number; minutes?: number } | null } | null
}

async function getProjectTimeEntries(api: RepliconApi, userUri: string, days: string[]) {
  const daySet = new Set(days)
  const result: TimeEntry[] = []
  for (const [start, end] of consecutiveRanges(days)) {
    for (const entry of await getTimeEntries(api, userUri, start, end)) {
      if (!entry.uri || (entry.entryDate && !daySet.has(fromRepliconDate(entry.entryDate)))) {
        continue
      }
      if (PROJECT_TIME.test(JSON.stringify(entry))) result.push(entry)
    }
  }
  return result
}

const metadata = (entry: TimeEntry, key: string) =>
  entry.customMetadata?.find((m) => m.keyUri === 'urn:replicon:time-entry-metadata-key:' + key)
    ?.value

interface TaskBillability {
  billable: boolean
  rateUri?: string
}

const BILLABLE_WITH_RATES = 'time-allocation-billable-billingrates-type:billable-with-billing-rates'
const PROJECT_RATE = 'urn:replicon:project-specific-billing-rate'

async function getTaskBillability(
  api: RepliconApi,
  timesheetUri: string,
  projectUri: string,
  taskUri: string,
): Promise<TaskBillability> {
  const allowed = await api.request(
    'TimesheetService1.svc/GetAllowedBillableAndBillingRateCombinationsForTimeAllocation',
    { page: 1, pageSize: 201, timesheetUri, projectUri, taskUri, textSearch: null },
  )
  const billable = JSON.stringify(allowed ?? null).includes(BILLABLE_WITH_RATES)
  return { billable, rateUri: billable ? PROJECT_RATE : undefined }
}

const entryKey = (
  day: string,
  taskUri = '',
  minutes: number,
  comment = '',
  activityUri = '',
  billable = false,
) => JSON.stringify([day, taskUri, minutes, comment, activityUri, billable])

function isUnchanged(
  tenant: string,
  timesheet: Timesheet,
  oldEntries: TimeEntry[],
  data: PlatformExportFormat,
  billabilityOf: (taskUri: string) => TaskBillability,
) {
  const oldKeys = oldEntries.map((e) =>
    entryKey(
      e.entryDate ? fromRepliconDate(e.entryDate) : '',
      metadata(e, 'task')?.uri,
      (e.interval?.hours?.hours ?? NaN) * 60 + (e.interval?.hours?.minutes ?? 0),
      metadata(e, 'comments')?.text,
      metadata(e, 'activity')?.uri,
      metadata(e, 'is-billable')?.bool === true,
    ),
  )
  const newKeys = timesheet.days.flatMap((day) =>
    data[day]
      .filter((w) => w.hours > 0)
      .map((w) =>
        entryKey(
          day,
          `urn:replicon-tenant:${tenant}:task:${w.taskIntId}`,
          Math.round(w.hours * 60),
          w.comment || '',
          w.taskActivityUri,
          billabilityOf(`urn:replicon-tenant:${tenant}:task:${w.taskIntId}`).billable,
        ),
      ),
  )
  return JSON.stringify(oldKeys.sort()) === JSON.stringify(newKeys.sort())
}

const deleteTimeEntry = (api: RepliconApi, timeEntryUri: string) =>
  api.request('TimeEntryService3.svc/DeleteTimeEntry', { timeEntryUri })

async function submit(api: RepliconApi, userUri: string, timesheet: Timesheet, resubmit = false) {
  const comments = resubmit ? ADJUSTMENT_COMMENT : ''
  const days = [...timesheet.days].sort()
  const submit2 = (comments: string) =>
    api.request('TimesheetApprovalService1.svc/Submit2', {
      timesheetUri: timesheet.uri,
      unitOfWorkId: randomUUID(),
      comments,
    })
  const submitWithComment = async () => {
    try {
      await submit2(comments)
    } catch (e) {
      if (comments || !COMMENT_REQUIRED.test(String(e))) throw e
      await submit2(ADJUSTMENT_COMMENT)
    }
  }
  const isSubmitted = async () => {
    const { statusUri } = await getTimesheetForDay(api, userUri, days[0])
    return (
      !!statusUri &&
      (TIMESHEET_STATUS_WAITING.test(statusUri) || TIMESHEET_STATUS_APPROVED.test(statusUri))
    )
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await submitWithComment()
      return
    } catch (e) {
      if (attempt >= SUBMIT_RETRY_DELAYS_MS.length || !SERVER_ERROR.test(String(e))) throw e
      console.warn('Submitting the timesheet ' + timesheet.uri + ' failed, retrying', e)
      await new Promise((resolve) => setTimeout(resolve, SUBMIT_RETRY_DELAYS_MS[attempt]))
      if (await isSubmitted().catch(() => false)) return
    }
  }
}

export async function exportViaApi(
  api: RepliconApi,
  currentTimesheetUri: string,
  data: PlatformExportFormat,
  submitTimesheets: boolean,
): Promise<void> {
  const tenant = /urn:replicon-tenant:([^:]+):/.exec(currentTimesheetUri)![1]
  const userUri = await getTimesheetOwner(api, currentTimesheetUri)

  for (const day of Object.keys(data)) {
    data[day].forEach((work) => timeEntryParameters(tenant, userUri, day, work))
  }

  const billabilityRequests = new Map<string, Promise<TaskBillability>>()
  for (const day of Object.keys(data)) {
    for (const work of data[day]) {
      const taskUri = `urn:replicon-tenant:${tenant}:task:${work.taskIntId}`
      billabilityRequests.set(
        taskUri,
        billabilityRequests.get(taskUri) ??
          getTaskBillability(api, currentTimesheetUri, work.projectUri!, taskUri),
      )
    }
  }
  const billabilityByTask = new Map<string, TaskBillability>()
  await Promise.all(
    [...billabilityRequests.entries()].map(async ([taskUri, promise]) => {
      billabilityByTask.set(taskUri, await promise)
    }),
  )
  const billabilityOf = (taskUri: string): TaskBillability => {
    const billability = billabilityByTask.get(taskUri)
    if (!billability) throw new Error(`The billability of the task ${taskUri} is unknown.`)
    return billability
  }

  const daysWithWork = Object.keys(data).filter((day) => data[day].some((w) => w.hours > 0))
  const workLocations = daysWithWork.length
    ? await getWorkLocations(api, userUri, daysWithWork)
    : new Map<string, unknown[]>()

  const days = Object.keys(data).sort()
  const timesheets: Timesheet[] = []
  for (const day of days) {
    let timesheet = timesheets.find((t) => t.start && t.end && t.start <= day && day <= t.end)
    if (!timesheet) {
      const found = await getTimesheetForDay(api, userUri, day)
      timesheet = timesheets.find((t) => t.uri === found.uri)
      if (!timesheet) {
        timesheet = { ...found, days: [] }
        timesheets.push(timesheet)
      }
    }
    timesheet.days.push(day)
  }

  const oldEntries = new Map<Timesheet, TimeEntry[]>()
  const unchanged = new Set<Timesheet>()
  for (const timesheet of timesheets) {
    const entries = await getProjectTimeEntries(api, userUri, timesheet.days)
    oldEntries.set(timesheet, entries)
    if (isUnchanged(tenant, timesheet, entries, data, billabilityOf)) {
      unchanged.add(timesheet)
    }
  }

  const lastDay = days[days.length - 1]
  const today = format(new Date(), 'yyyy-MM-dd')
  for (const timesheet of timesheets) {
    const approved = !!timesheet.statusUri && TIMESHEET_STATUS_APPROVED.test(timesheet.statusUri)
    const waiting = !!timesheet.statusUri && TIMESHEET_STATUS_WAITING.test(timesheet.statusUri)
    const periodOver = !timesheet.end || timesheet.end <= lastDay || timesheet.end < today
    const submitted = approved || waiting
    const submitNow = submitTimesheets && periodOver && !submitted

    if (unchanged.has(timesheet)) {
      if (submitNow) await submit(api, userUri, timesheet)
      continue
    }

    if (submitted) await reopen(api, timesheet)

    const newEntries: string[] = []
    try {
      for (const day of timesheet.days) {
        for (const work of data[day].filter((w) => w.hours > 0)) {
          const result = await api.request(
            'TimeEntryService3.svc/PutTimeEntry',
            timeEntryParameters(
              tenant,
              userUri,
              day,
              work,
              workLocations.get(day),
              billabilityOf(`urn:replicon-tenant:${tenant}:task:${work.taskIntId}`),
            ),
          )
          const uri = TIME_ENTRY_URI.exec(JSON.stringify(result))?.[0]
          if (uri) newEntries.push(uri)
        }
      }
    } catch (e) {
      for (const uri of newEntries) {
        await deleteTimeEntry(api, uri).catch((e2) => console.error('Could not undo ' + uri, e2))
      }
      if (submitted) {
        await submit(api, userUri, timesheet, true).catch((e2) =>
          console.error('Could not submit the reopened timesheet ' + timesheet.uri + ' again', e2),
        )
      }
      throw e
    }

    for (const entry of oldEntries.get(timesheet)!) {
      await deleteTimeEntry(api, entry.uri!)
    }
    if (submitNow || submitted) {
      await submit(api, userUri, timesheet, submitted)
    }
  }
}
