import {
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { CheckCircleOutlined, ErrorOutlined } from '@mui/icons-material'
import * as React from 'react'
import { useState } from 'react'
import { observer } from 'mobx-react-lite'
import { PlatformState } from '../PlatformState'
import { ZeddSettings } from '../ZeddSettings'
import { useDebouncedCallback } from '../util'
import { countries, federalStates } from '../holidays'

// const _inExternal = (e: React.MouseEvent<HTMLAnchorElement>) => {
//   openExternal(e.currentTarget.href)
//   e.preventDefault()
// }

const NUMBER_WIDTH = 160

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Box component='section' sx={{ '&:not(:first-of-type)': { mt: 4 } }}>
    <Typography variant='overline' color='text.secondary' component='h3' sx={{ mb: 1 }}>
      {title}
    </Typography>
    <Stack spacing={2.5}>{children}</Stack>
  </Box>
)

const Row = ({
  label,
  help,
  children,
}: {
  label: string
  help?: string
  children: React.ReactNode
}) => (
  <Box
    sx={{
      display: 'grid',
      gridTemplateColumns: { xs: '1fr', sm: '220px 1fr' },
      columnGap: 3,
      rowGap: 1,
      alignItems: 'start',
    }}
  >
    <Box sx={{ pt: 1 }}>
      <Typography variant='body2' sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      {help && (
        <Typography variant='caption' color='text.secondary' component='p' sx={{ mt: 0.5 }}>
          {help}
        </Typography>
      )}
    </Box>
    <Box sx={{ minWidth: 0 }}>{children}</Box>
  </Box>
)

export const SettingsDialog = observer(
  ({
    done,
    platformState,
    settings,
    checkCgJira,
  }: {
    done: () => void
    platformState: PlatformState
    settings: ZeddSettings
    checkCgJira: (cgJira: ZeddSettings['cgJira']) => Promise<any>
  }) => {
    const [edgeProfileReset, setEdgeProfileReset] = useState(
      {} as { error?: any; ok?: true; resetting?: true },
    )
    const [cgJiraStatus, setCgJiraStatus] = useState(
      {} as { error?: any; ok?: true; checking?: true },
    )

    const [textFieldOTTLink, setTextFieldOTTLink] = useState(settings.ottLink)
    const [textFieldRepliconLink, setTextFieldRepliconLink] = useState(settings.repliconLink)

    const checkCgJiraDebounced = useDebouncedCallback(
      () => {
        const cgJira = settings.cgJira
        if (cgJira.url && settings.cgJira.token) {
          setCgJiraStatus({ checking: true })
          checkCgJira(cgJira)
            .then(() => setCgJiraStatus({ ok: true }))
            .catch((error) => setCgJiraStatus({ error }))
        }
      },
      [checkCgJira, settings],
      1000,
    )

    function updateWorkmask(newValueofHours: number) {
      const actualSumOfHours = settings.workmask.reduce(
        (total, day) => (total = total + day.valueOf()),
        0,
      )
      const workingDays = settings.workmask.slice(0, 5)
      const valueToChange =
        newValueofHours - actualSumOfHours > 0 ? Math.min(...workingDays) : Math.max(...workingDays)
      const indexToChange = workingDays.indexOf(valueToChange)

      const value = newValueofHours < actualSumOfHours ? -1 : 1

      settings.workmask[indexToChange] = settings.workmask[indexToChange] + value
    }

    function changeDayHours(dayHours: number): number {
      return dayHours < 0 ? 0 : dayHours > 12 ? 12 : dayHours
    }

    const statusIcon = (status: { error?: any; ok?: true; checking?: true }) =>
      status.checking ? (
        <CircularProgress size={18} />
      ) : status.ok ? (
        <CheckCircleOutlined fontSize='small' color='success' />
      ) : status.error ? (
        <Tooltip title={'' + status.error}>
          <ErrorOutlined fontSize='small' color='error' style={{ cursor: 'help' }} />
        </Tooltip>
      ) : null

    return (
      <Dialog
        open={true}
        onClose={(_) => done()}
        aria-labelledby='config-dialog-title'
        maxWidth='md'
        fullWidth
        scroll='paper'
      >
        <DialogTitle id='config-dialog-title'>Settings</DialogTitle>
        <DialogContent dividers>
          <Section title='Working time'>
            <Row
              label='Hour mask'
              help='Regular working hours per day. Used for sick days and holidays.'
            >
              <Stack direction='row' spacing={1}>
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d, di) => (
                  <TextField
                    key={d}
                    label={d}
                    type='number'
                    style={{ width: 64 }}
                    value={settings.workmask[di]}
                    onChange={(e) =>
                      (settings.workmask[di] = +changeDayHours(parseInt(e.target.value)))
                    }
                    slotProps={{ htmlInput: { min: 0, max: 12, step: 1 } }}
                  />
                ))}
              </Stack>
            </Row>
            <Row label='Weekly working time'>
              <TextField
                type='number'
                style={{ width: NUMBER_WIDTH }}
                value={settings.workmask.reduce((total, day) => (total = total + day.valueOf()), 0)}
                onChange={(e) => updateWorkmask(parseInt(e.target.value))}
                slotProps={{
                  input: {
                    endAdornment: <InputAdornment position='end'>hours</InputAdornment>,
                  },
                  htmlInput: { min: 1, max: 168, step: 1 },
                }}
              />
            </Row>
            <Row
              label='Start hour'
              help='First hour shown in the calendar, and start hour for holidays etc.'
            >
              <TextField
                type='number'
                style={{ width: NUMBER_WIDTH }}
                value={settings.startHour}
                onChange={(e) => (settings.startHour = +e.target.value)}
                slotProps={{
                  input: {
                    endAdornment: <InputAdornment position='end'>:00</InputAdornment>,
                  },
                  htmlInput: { min: 1, max: 60, step: 1 },
                }}
              />
            </Row>
            <Row label='Min idle time' help='Idle time after which you count as away.'>
              <TextField
                type='number'
                style={{ width: NUMBER_WIDTH }}
                value={settings.minIdleTimeMin}
                onChange={(e) => (settings.minIdleTimeMin = +e.target.value)}
                slotProps={{
                  input: {
                    endAdornment: <InputAdornment position='end'>minutes</InputAdornment>,
                  },
                  htmlInput: { min: 1, max: 60, step: 1 },
                }}
              />
            </Row>
            <Row label='Time format'>
              <ToggleButtonGroup
                exclusive
                size='small'
                value={settings.timeFormat}
                onChange={(_, v) => v && (settings.timeFormat = v)}
              >
                <ToggleButton value='bt'>BT</ToggleButton>
                <ToggleButton value='hours'>Hours:Minutes</ToggleButton>
              </ToggleButtonGroup>
            </Row>
            <Row label='Ersatz task'>
              <TextField
                fullWidth
                value={settings.ersatzTask}
                onChange={(e) => (settings.ersatzTask = e.target.value.trim())}
              />
            </Row>
          </Section>

          <Section title='Window'>
            <Row
              label='Keep always on top'
              help='Shrinks to an always-on-top bar after losing focus.'
            >
              <ToggleButtonGroup
                exclusive
                size='small'
                value={'' + settings.keepHovering}
                onChange={(_, v: string | null) => {
                  if (!v) return
                  settings.keepHovering = (
                    { false: false, true: true, vertical: 'vertical' } as const
                  )[v as 'false' | 'true' | 'vertical']
                }}
              >
                <ToggleButton value='false'>No</ToggleButton>
                <ToggleButton value='true'>Horizontal</ToggleButton>
                <ToggleButton value='vertical'>Vertical</ToggleButton>
              </ToggleButtonGroup>
            </Row>
          </Section>

          <Section title='Platforms'>
            <Row label='OTT URL'>
              <TextField
                fullWidth
                value={textFieldOTTLink}
                onChange={(e) => {
                  setTextFieldOTTLink(e.target.value)
                  settings.ottLink = e.target.value.trim()
                }}
              />
            </Row>
            <Row label='Replicon URL'>
              <TextField
                fullWidth
                value={textFieldRepliconLink}
                onChange={(e) => {
                  setTextFieldRepliconLink(e.target.value)
                  settings.repliconLink = e.target.value.trim()
                }}
              />
            </Row>
            <Row label='Default Replicon activity'>
              <Autocomplete
                size='small'
                options={platformState.taskActivities.map((a) => a.name)}
                value={settings.repliconActivity}
                isOptionEqualToValue={(option, value) => option === value}
                onChange={(_, newState) => {
                  settings.repliconActivity = newState || ''
                }}
                renderOption={(props, option) => <li {...props}>{option}</li>}
                renderInput={(params) => <TextField {...params} placeholder='Choose activity' />}
              />
            </Row>
            <Row label='Open Edge in'>
              <ToggleButtonGroup
                exclusive
                size='small'
                value={settings.chromeHeadless ? 'background' : 'foreground'}
                onChange={(_, v) => v && (settings.chromeHeadless = 'background' === v)}
              >
                <ToggleButton value='foreground'>Foreground</ToggleButton>
                <ToggleButton value='background'>Background</ToggleButton>
              </ToggleButtonGroup>
            </Row>
            <Row
              label='Edge profile'
              help='zedd uses its own Microsoft Edge profile, which keeps the Microsoft login between imports/exports.'
            >
              <Stack direction='row' spacing={2} sx={{ alignItems: 'center' }}>
                <Button
                  variant='outlined'
                  disabled={!!edgeProfileReset.resetting}
                  onClick={async () => {
                    setEdgeProfileReset({ resetting: true })
                    try {
                      await platformState.resetEdgeProfile()
                      setEdgeProfileReset({ ok: true })
                    } catch (error) {
                      setEdgeProfileReset({ error })
                    }
                  }}
                >
                  Reset Edge profile
                </Button>
                {edgeProfileReset.error ? (
                  <Typography variant='body2' color='error'>
                    {'' + edgeProfileReset.error}
                  </Typography>
                ) : edgeProfileReset.ok ? (
                  <Typography variant='body2' color='success.main'>
                    Profile deleted.
                  </Typography>
                ) : null}
              </Stack>
            </Row>
          </Section>

          <Section title='Public holidays'>
            <Row label='Country'>
              <Autocomplete
                size='small'
                options={countries}
                value={settings.location}
                isOptionEqualToValue={(option, value) => option.code === value.code}
                onChange={(_, newCountrie) => {
                  settings.location = newCountrie
                  if (newCountrie?.code !== 'DE') {
                    settings.federalState = null
                  } else {
                    settings.federalState = { label: '', code: '' }
                  }
                }}
                renderOption={(props, option) => (
                  <li {...props}>
                    <div>{option.label}</div>
                  </li>
                )}
                renderInput={(params) => <TextField {...params} placeholder='Choose a country' />}
              />
            </Row>
            {settings.location && settings.location.code === 'DE' && (
              <Row label='Federal state'>
                <Autocomplete
                  size='small'
                  options={federalStates}
                  value={settings.federalState}
                  isOptionEqualToValue={(option, value) => option.code === value.code}
                  onChange={(_, newState) => {
                    settings.federalState = newState
                  }}
                  renderOption={(props, option) => (
                    <li {...props}>
                      <div>{option.label}</div>
                    </li>
                  )}
                  renderInput={(params) => (
                    <TextField {...params} placeholder='Choose your state' />
                  )}
                />
              </Row>
            )}
          </Section>

          <Section title='JIRA'>
            <Row
              label='PL JIRA'
              help='Leave blank if not relevant. If necessary, add required root certificates to the Windows root certificate store.'
            >
              <Stack spacing={2}>
                <TextField
                  fullWidth
                  label='URL'
                  placeholder='http://...'
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position='end'>secure/Dashboard.jspa</InputAdornment>
                      ),
                    },
                  }}
                  value={settings.cgJira.url}
                  onChange={(e) => {
                    settings.cgJira.url = e.target.value.trim()
                    checkCgJiraDebounced()
                  }}
                />
                <TextField
                  fullWidth
                  label='Personal access token'
                  value={settings.cgJira.token}
                  onChange={(e) => {
                    settings.cgJira.token = e.target.value.trim()
                    checkCgJiraDebounced()
                  }}
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position='end'>{statusIcon(cgJiraStatus)}</InputAdornment>
                      ),
                    },
                  }}
                />
              </Stack>
            </Row>
            <Row
              label='JIRA 2'
              help='Used for links when a task name contains a JIRA key from a project that is not in the JIRA above.'
            >
              <TextField
                fullWidth
                label='URL'
                placeholder='http://...'
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position='end'>secure/Dashboard.jspa</InputAdornment>
                    ),
                  },
                }}
                value={settings.jira2.url}
                onChange={(e) => (settings.jira2.url = e.target.value.trim())}
              />
            </Row>
          </Section>
        </DialogContent>
        <DialogActions>
          <Button variant='contained' onClick={(_) => done()}>
            Done
          </Button>
        </DialogActions>
      </Dialog>
    )
  },
)
