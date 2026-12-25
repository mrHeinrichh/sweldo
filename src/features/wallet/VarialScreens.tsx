import { createContext, useContext, type ReactNode } from 'react'
import {
  ArrowLeft, ArrowUp, Check, ChevronDown, ChevronRight, CircleHelp, Copy, ExternalLink, Globe, LayoutGrid, Pencil, Plus,
  Puzzle, QrCode, RefreshCw, ScanLine, Server, Settings, Shield, SlidersHorizontal, SquareAsterisk, Wallet, X,
} from 'lucide-react'
import { SweldoLogo, SweldoMark } from '../../ui/Logo'

// The screens of the Varial app that people are sent to, drawn from its own words, icons and order (version 1.33), a
// little larger and with less on them. When Varial changes a screen, change it here: every guide draws from these.

/** What is tapped on the screen that's showing. */
const Tapped = createContext<string | null>(null)
/** Varial in a browser has a few words of its own. */
const InBrowser = createContext(false)

const HAND = 'M10 9.5V4a2 2 0 0 0-4 0v11.2l-1.76-1.8a2 2 0 0 0-2.83 2.82l3.6 3.6C6.5 21.14 8.2 22 11 22h3a8 8 0 0 0 8-8v-3a2 2 0 0 0-4 0v-1a2 2 0 0 0-4 0V9a2 2 0 0 0-4 0z'

/** Something that can be tapped. When it's this one's turn, it's ringed and a finger comes and does it. */
function Spot({ name, className = '', children }: { name: string; className?: string; children: ReactNode }) {
  const tapped = useContext(Tapped) === name
  return (
    <span className={`${className} ${tapped ? 'vs-spot' : ''}`}>
      {children}
      {tapped && <><i className="vs-ring" /><svg className="vs-hand" viewBox="0 0 24 24"><path d={HAND} /></svg></>}
    </span>
  )
}

const MAIN = 'is-main'
const TEST = 'is-test'
const Net = ({ kind }: { kind: typeof MAIN | typeof TEST }) => <><i className={`vs-dot ${kind}`} />{kind === MAIN ? 'Main Net' : 'Test Net'}</>
const Title = ({ children }: { children: ReactNode }) => <div className="vs-title"><ArrowLeft />{children}</div>
const Row = ({ icon, children, end }: { icon?: ReactNode; children: ReactNode; end?: ReactNode }) => <div className="vs-row">{icon}<span>{children}</span>{end}</div>

function Home({ account = 1, behind }: { account?: 1 | 2; behind?: boolean }) {
  return (
    <div className={behind ? 'vs-behind' : ''}>
      <div className="vs-top">
        <Spot name="account" className="vs-account"><i className={`vs-face is-${account}`} />Account {account}<ChevronDown /></Spot>
        <Spot name="scan" className="vs-icon"><ScanLine /></Spot>
        <span className="vs-icon"><LayoutGrid /></span>
      </div>
      <p className="vs-total">$0.00</p>
      <div className="vs-tiles"><span><Plus />Add</span><span><ArrowUp />Send</span><span><RefreshCw />Swap</span></div>
      <p className="vs-tabs"><b>Tokens</b>Collectibles</p>
    </div>
  )
}

/** What comes up over the home screen after a tap on the account's name. */
function Accounts({ open = 1, both, copied }: { open?: 1 | 2; both?: boolean; copied?: boolean }) {
  const inBrowser = useContext(InBrowser)
  return (
    <>
      <Home account={open} behind />
      <div className="vs-sheet">
        <div className="vs-ends">
          <Spot name="gear" className="vs-round"><Settings /></Spot>
          <i className={`vs-face is-big is-${open}`} />
          <span className="vs-round"><X /></span>
        </div>
        <p className="vs-name"><b>Account {open}</b>{open === 1 ? 'GDXK…7Q2A' : 'GBTR…M4WE'}</p>
        <div className="vs-rounds">
          <span className="vs-round"><QrCode /></span>
          <Spot name="copy" className="vs-round"><Copy /></Spot>
          <span className="vs-round"><ExternalLink /></span>
          <span className="vs-round"><Pencil /></span>
        </div>
        <div className="vs-list">
          <Spot name="first" className="vs-row"><i className="vs-face is-1" /><span>Account 1</span>{open === 1 && <Check />}</Spot>
          {both && <div className="vs-row"><i className="vs-face is-2" /><span>Account 2</span>{open === 2 && <Check />}</div>}
          <Spot name="add" className="vs-add"><Plus />Add wallet</Spot>
        </div>
      </div>
      {copied && <p className="vs-toast"><Check />{inBrowser ? 'Address GBTR…M4WE copied!' : 'Account address copied!'}</p>}
    </>
  )
}

function Network({ behind }: { behind?: boolean }) {
  return (
    <div className={behind ? 'vs-behind' : ''}>
      <Title>Network</Title>
      <p className="vs-label">Current network</p>
      <Spot name="box" className="vs-box"><Net kind={MAIN} /><ChevronDown /></Spot>
      <div className="vs-lesser">
        <p className="vs-label">Network Settings</p>
        <Row end={<ChevronRight />}>Main Net</Row>
        <Row end={<ChevronRight />}>Test Net</Row>
      </div>
    </div>
  )
}

/**
 * What Varial asks, whether it's to connect or to approve. The button that says yes is the white one. A phone warns about
 * every site on Test Net, because it can't look them up there. A browser doesn't, and calls the button by what it does.
 */
function Ask({ approving }: { approving?: boolean }) {
  const inBrowser = useContext(InBrowser)
  return (
    <>
      <Home behind />
      <div className="vs-sheet is-ask">
        <div className="vs-site"><SweldoMark size={36} /><p><b>{approving ? 'Confirm transaction' : 'Sweldo'}</b>getsweldo.com</p></div>
        {!inBrowser && <p className="vs-caution">Proceed with caution<ChevronRight /></p>}
        <div className="vs-card">
          <Row icon={<Wallet />} end={<b>Account 1</b>}>Wallet</Row>
          <Row icon={<Globe />} end={<b>Test Net</b>}>Network</Row>
        </div>
        <div className="vs-answers"><span>Cancel</span><Spot name="yes" className="is-yes">{!inBrowser ? 'Continue' : approving ? 'Confirm' : 'Connect'}</Spot></div>
      </div>
    </>
  )
}

function Password() {
  const inBrowser = useContext(InBrowser)
  return (
    <>
      <Title>{inBrowser ? 'Enter your password' : 'Verify Password'}</Title>
      <p className="vs-label">{inBrowser ? 'Enter your account password to verify your account.' : 'Enter your password'}</p>
      <span className="vs-box">• • • • • • • •</span>
      <Spot name="new" className="vs-white">{inBrowser ? 'Create New Address' : 'Create New Wallet'}</Spot>
    </>
  )
}

/** Back on this page, which is light where Varial is dark. */
function Sweldo({ done, field }: { done?: string; field?: 'empty' | 'filled' }) {
  return (
    <div className="vs-sweldo">
      <SweldoLogo size={26} />
      {done && <p className="vs-done"><i><Check /></i>{done}</p>}
      {field && (
        <>
          <p className="vs-label">Wallet address</p>
          <div className="vs-field"><span>{field === 'filled' ? 'GBTR…M4WE' : 'G…'}</span><Spot name="paste" className="vs-paste">Paste</Spot></div>
        </>
      )}
    </div>
  )
}

const SCREENS = {
  home: <Home />,
  accounts: <Accounts />,
  settings: (
    <>
      <Title>Settings</Title>
      <div className="vs-list">
        <Row icon={<SlidersHorizontal />} end={<ChevronRight />}>Preferences</Row>
        <Spot name="network" className="vs-row"><Server /><span>Network</span><ChevronRight /></Spot>
        <Row icon={<Shield />} end={<ChevronRight />}>Security</Row>
        <Row icon={<CircleHelp />} end={<ChevronRight />}>Help</Row>
      </div>
    </>
  ),
  network: <Network />,
  choose: (
    <>
      <Network behind />
      <div className="vs-sheet is-choice">
        <Row end={<Check />}><Net kind={MAIN} /></Row>
        <Spot name="test" className="vs-row"><span><Net kind={TEST} /></span></Spot>
      </div>
    </>
  ),
  connect: <Ask />,
  approve: <Ask approving />,
  add: (
    <>
      <Title>Add wallet</Title>
      <Spot name="create" className="vs-choice"><Plus /><span><b>Create a new wallet</b>Create a wallet from your seed phrase</span></Spot>
      <span className="vs-choice vs-lesser"><SquareAsterisk /><span><b>Import a Stellar secret key</b>Add a wallet using a secret key</span></span>
    </>
  ),
  password: <Password />,
  second: <Home account={2} />,
  secondCopy: <Accounts open={2} both />,
  secondCopied: <Accounts open={2} both copied />,
  welcome: <><i className="vs-face is-huge is-1" /><p className="vs-hello">Welcome</p><Spot name="create" className="vs-white">Create a new wallet</Spot><span className="vs-gray">Import wallet</span></>,
  words: <><Title>Recovery Phrase</Title><div className="vs-words">{Array.from({ length: 12 }, (_, index) => <span key={index} />)}</div><p className="vs-paper"><Pencil />Write it on paper</p></>,
  message: <div className="vs-chat"><p>What’s your wallet address?</p><p className="is-mine">GDXK…7Q2A</p><div><span>GDXK…7Q2A</span><Spot name="send" className="vs-send"><ArrowUp /></Spot></div></div>,
  connected: <Sweldo done="Connected" />,
  approved: <Sweldo done="Approved" />,
  back: <Sweldo done="Test Net is on" />,
  paste: <Sweldo field="empty" />,
} satisfies Record<string, ReactNode>

export type ScreenName = keyof typeof SCREENS

/** The device that the guide happens on: a phone, or the little window Varial opens under its icon in a browser. */
export function VarialScreen({ screen, tap = null, device }: { screen: ScreenName | 'icon'; tap?: string | null; device: 'phone' | 'window' }) {
  return (
    <Tapped.Provider value={tap}><InBrowser.Provider value={device === 'window'}>
      {device === 'window' && (
        <div className="vs-browser">
          <span className="vs-address">getsweldo.com</span>
          <Puzzle />
          <Spot name="icon" className="vs-extension"><i className="vs-face is-1" /></Spot>
        </div>
      )}
      {screen !== 'icon' && <div className={`vs is-${device} on-${screen}`} key={screen}>{SCREENS[screen]}</div>}
    </InBrowser.Provider></Tapped.Provider>
  )
}
