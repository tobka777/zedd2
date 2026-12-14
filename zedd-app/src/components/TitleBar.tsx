import { AppBar, Badge, Button, Menu as MuiMenu, MenuItem, Tooltip } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import {
  Close as CloseIcon,
  CropSquare as CropSquareIcon,
  FilterNone as FilterNoneIcon,
  Menu as MenuIcon,
  PlayArrow as PlayArrowIcon,
  PushPin as PinnedIcon,
  PushPinOutlined as UnpinnedIcon,
  Remove as ToHoverIcon,
  Stop as StopIcon,
} from '@mui/icons-material'
import { BrowserWindow, ipcRenderer } from 'electron'
import { getCurrentWindow, app, autoUpdater } from '@electron/remote'
import { observer, useLocalObservable } from 'mobx-react-lite'
import * as React from 'react'
import { useEffect, useState } from 'react'

import { AppState } from '../AppState'
import { formatHoursHHmm } from '../util'
import { ZeddSvgIcon } from './ZeddSvgIcon'

interface TitleBarProps {
  state: AppState
  menuItems: { label: string; click: () => void }[]
  showContextMenu: () => void
}

const windowIconSize = { fontSize: 18 }
const MaximizeIcon = () => <CropSquareIcon sx={windowIconSize} />
const RestoreIcon = () => <FilterNoneIcon sx={{ ...windowIconSize, transform: 'rotate(180deg)' }} />

const toggleWindowMaximized = (bw: BrowserWindow) =>
  bw.isMaximized() ? bw.unmaximize() : bw.maximize()

export const TitleBar = observer(({ state, menuItems, showContextMenu }: TitleBarProps) => {
  const vertical = state.hoverMode && 'vertical' === state.config.keepHovering

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)

  const theme = useTheme()

  const local = useLocalObservable(() => ({
    maximized: getCurrentWindow().isMaximized(),
  }))

  useEffect(() => {
    const win = getCurrentWindow()
    const onMaximize = () => (local.maximized = true)
    const onUnmaximize = () => !state.hoverMode && (local.maximized = false)
    win.on('maximize', onMaximize)
    win.on('unmaximize', onUnmaximize)
    return () => {
      win.removeListener('maximize', onMaximize)
      win.removeListener('unmaximize', onUnmaximize)
    }
  }, [local, state])

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget)
  }

  const handleClose = () => {
    setAnchorEl(null)
  }

  return (
    <AppBar
      // 37px seems to be the min. window height
      style={{
        ['WebkitAppRegion' as any]: 'drag',
        display: 'flex',
        flexDirection: vertical ? 'column' : 'row',
        height: vertical ? '100%' : 37,
        width: vertical ? 43 : '100%',
        alignItems: 'center',
        backgroundColor: state.currentTask
          .getColor()
          .set('hsl.s', 0.45)
          .set('hsl.l', 'dark' === theme.palette.mode ? 0.18 : 0.9)
          .css(),
        color: theme.palette.text.primary,
      }}
      elevation={0}
      position='static'
      onContextMenu={showContextMenu}
    >
      <div
        style={{
          margin: 8,
          height: 32,
          display: 'flex',
          alignItems: 'center',
          cursor: 'move',
        }}
      >
        <ZeddSvgIcon
          progress={((state.getDayProgress(new Date()) * 12) | 0) / 12}
          res={24}
          stopped={!state.timingInProgess}
        />
      </div>
      {!state.hoverMode && (
        <Button
          onClick={handleClick}
          style={{ color: 'inherit', ['WebkitAppRegion' as any]: 'no-drag' }}
        >
          <Badge variant='dot' color='secondary' invisible={!state.updateAvailable}>
            <MenuIcon />
          </Badge>
        </Button>
      )}
      <MuiMenu
        style={{
          ['WebkitAppRegion' as any]: 'no-drag',
        }}
        transitionDuration={0}
        id='simple-menu'
        anchorEl={anchorEl}
        keepMounted
        open={!!anchorEl}
        onClose={handleClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        {menuItems.map(({ label, click }) => (
          <MenuItem
            key={label}
            onClick={() => {
              click()
              setAnchorEl(null)
            }}
          >
            {label}
          </MenuItem>
        ))}
        <MenuItem onClick={() => (state.whatsNewDialogOpen = true)}>
          {app.getVersion() + (global.isDev ? ' (dev)' : '')}
        </MenuItem>
        {state.updateAvailable && (
          <MenuItem
            onClick={() => {
              if (state.updateAvailable) {
                ipcRenderer.send('quit')
              } else {
                autoUpdater.checkForUpdates()
              }
              setAnchorEl(null)
            }}
          >
            {`Update ${app.getVersion()} → ${state.updateAvailable}`}
          </MenuItem>
        )}
      </MuiMenu>
      <Tooltip title={formatHoursHHmm(state.getDayWorkedHours(new Date()))}>
        <Button
          style={{
            ['WebkitAppRegion' as any]: 'no-drag',
            width: !vertical ? '64px' : '37px',
            height: vertical ? '64px' : '37px',
            color: 'inherit',
          }}
          onClick={() => state.toggleTimingInProgress()}
        >
          {state.timingInProgess ? <StopIcon /> : <PlayArrowIcon />}
        </Button>
      </Tooltip>
      {/* {state.lastAction} */}
      <div
        style={{
          fontSize: vertical ? 'initial' : 'large',
          margin: vertical ? theme.spacing(1, 0) : theme.spacing(0, 1),
          // writingMode: vertical ? 'vertical-rl' : 'horizontal-tb',
        }}
      >
        {state.formatHours(state.getTaskHours(state.currentTask))}
      </div>
      <div
        style={{
          fontSize: 'large',
          flexGrow: 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          writingMode: vertical ? 'vertical-rl' : 'horizontal-tb',
        }}
      >
        {state.currentTask.name}
      </div>
      {!state.hoverMode && (
        <Tooltip
          title={
            state.config.pinned
              ? 'Pinned: the window stays open. Click to shrink it to the always-on-top bar ' +
                'after losing focus again.'
              : "Pin the window, so it doesn't shrink to the always-on-top bar after losing focus."
          }
        >
          <Button
            aria-pressed={state.config.pinned}
            onClick={() => {
              state.config.togglePinned()
              state.config
                .saveToFile()
                .catch((e) => console.error('Could not save the settings', e))
            }}
            style={{ color: 'inherit', borderRadius: 0, ['WebkitAppRegion' as any]: 'no-drag' }}
          >
            {state.config.pinned ? (
              <PinnedIcon sx={windowIconSize} />
            ) : (
              <UnpinnedIcon sx={windowIconSize} />
            )}
          </Button>
        </Tooltip>
      )}
      {!state.hoverMode && (
        <Button
          onClick={() => getCurrentWindow().minimize()}
          style={{ color: 'inherit', borderRadius: 0, ['WebkitAppRegion' as any]: 'no-drag' }}
        >
          <ToHoverIcon />
        </Button>
      )}
      {state.hoverMode && (
        <Button
          onClick={() => (state.hoverMode = false)}
          style={{ color: 'inherit', borderRadius: 0, ['WebkitAppRegion' as any]: 'no-drag' }}
        >
          {local.maximized ? <MaximizeIcon /> : <RestoreIcon />}
        </Button>
      )}
      {!state.hoverMode && (
        <Button
          onClick={() => toggleWindowMaximized(getCurrentWindow())}
          style={{ color: 'inherit', borderRadius: 0, ['WebkitAppRegion' as any]: 'no-drag' }}
        >
          {local.maximized ? <RestoreIcon /> : <MaximizeIcon />}
        </Button>
      )}
      {!state.hoverMode && (
        <Button
          onClick={() => getCurrentWindow().hide()}
          style={{ color: 'inherit', borderRadius: 0, ['WebkitAppRegion' as any]: 'no-drag' }}
        >
          <CloseIcon />
        </Button>
      )}
    </AppBar>
  )
})
