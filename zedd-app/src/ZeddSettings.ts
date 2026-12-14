import { promises as fsp } from 'fs'
import { makeObservable, observable } from 'mobx'
import { custom, deserialize, raw, serializable, serialize } from 'serializr'

export class ZeddSettings {
  constructor(fromFile?: string) {
    this.fromFile = fromFile!
    makeObservable(this)
  }

  public static async readFromFile(file: string): Promise<ZeddSettings> {
    const json: Record<string, unknown> = JSON.parse(await fsp.readFile(file, 'utf8'))
    const settings = deserialize(ZeddSettings, json)
    settings.fromFile = file
    return settings
  }

  public async saveToFile(file: string = this.fromFile) {
    return fsp.writeFile(file, JSON.stringify(serialize(this), undefined, '  '), 'utf8')
  }

  private fromFile: string

  /**
   * regular worktimes. used for sick/holidays
   * format: [mondayHours, tuesdayHours, ...]
   *
   */
  @observable
  @serializable(raw())
  public workmask = [8, 8, 8, 8, 8, 0, 0]

  /**
   * first hour of the calendar by default, as well as start hour for holidays etc
   *
   */
  @observable
  @serializable(raw())
  public startHour = 8

  /**
   * Name of the ERSATZ Task. You can configure the
   * Account in the app.
   */
  @observable
  @serializable(raw())
  public ersatzTask = 'ERSATZ'

  /**
   * Link to OTT. Everything before the '#'.
   */
  @observable
  @serializable(raw())
  public ottLink = ''

  /**
   * Link to Replicon. Everything before the '#'.
   */
  @observable
  @serializable(raw())
  public repliconLink = ''

  /**
   * Default Activity for Replicon. Used for OTT to Replicon Mapping.
   */
  @observable
  @serializable(raw())
  public repliconActivity = ''

  /**
   * Open Edge (Replicon/OTT) in headless mode (background); the name is kept for saved settings
   */
  @observable
  @serializable
  public chromeHeadless = false

  /**
   * mininum user idle time in minutes which counts as "user is away"
   */
  @observable
  @serializable
  public minIdleTimeMin = 15

  @observable
  @serializable(raw())
  public cgJira = {
    // Everything *before* 'secure/Dashboard.jspa'.
    url: '',
    token: '',
    currentIssuesJql: 'assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC',

    // updated automatically by the app
    keys: [] as string[],
  }

  @observable
  @serializable(raw())
  public jira2 = {
    // Everything *before* 'secure/Dashboard.jspa'.
    url: '',
  }

  @observable
  @serializable
  public keepHovering: boolean | 'vertical' = false

  /**
   * The keepHovering mode to go back to when the window is unpinned with the pin button.
   */
  @observable
  @serializable
  public keepHoveringWhenUnpinned: true | 'vertical' = true

  /**
   * Pinned, the window doesn't shrink to the always-on-top bar (keepHovering = false).
   */
  public get pinned(): boolean {
    return !this.keepHovering
  }

  public togglePinned(): void {
    if (this.keepHovering) {
      this.keepHoveringWhenUnpinned = this.keepHovering
      this.keepHovering = false
    } else {
      this.keepHovering = this.keepHoveringWhenUnpinned
    }
  }

  @serializable(
    custom(
      (x) => x,
      (x) => (x === 'https://hazel-peach.now.sh' ? 'https://hazel-peach.vercel.app/' : x),
    ),
  )
  public updateServer = 'https://hazel-peach.now.sh'

  @observable
  @serializable
  public timeFormat: 'hours' | 'bt' = 'hours'

  @observable
  @serializable(raw())
  public location: { code: string; label: string } | null = { code: '', label: '' }

  @observable
  @serializable(raw())
  public federalState: { code: string; label: string } | null = { code: '', label: '' }
}
