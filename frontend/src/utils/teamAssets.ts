// Shared team visuals for all 10 IPL franchises — used by the Live Auction
// TeamCard and the Admin TeamPursePanel so logos/themes never diverge.
import cskLogo from '../assets/teams/csk.png'
import miLogo from '../assets/teams/mi.png'
import rcbLogo from '../assets/teams/rcb.png'
import kkrLogo from '../assets/teams/kkr.png'
import gtLogo from '../assets/teams/gt.png'
import dcLogo from '../assets/teams/dc.png'
import lsgLogo from '../assets/teams/lsg.png'
import pbksLogo from '../assets/teams/pbks.png'
import rrLogo from '../assets/teams/rr.png'
import srhLogo from '../assets/teams/srh.png'

export const TEAM_LOGOS: Record<string, { src: string; alt: string }> = {
  CSK: { src: cskLogo, alt: 'Chennai Super Kings' },
  MI: { src: miLogo, alt: 'Mumbai Indians' },
  RCB: { src: rcbLogo, alt: 'Royal Challengers Bengaluru' },
  KKR: { src: kkrLogo, alt: 'Kolkata Knight Riders' },
  GT: { src: gtLogo, alt: 'Gujarat Titans' },
  DC: { src: dcLogo, alt: 'Delhi Capitals' },
  LSG: { src: lsgLogo, alt: 'Lucknow Super Giants' },
  PBKS: { src: pbksLogo, alt: 'Punjab Kings' },
  RR: { src: rrLogo, alt: 'Rajasthan Royals' },
  SRH: { src: srhLogo, alt: 'Sunrisers Hyderabad' },
}

export const TEAM_THEME: Record<string, { border: string; header: string }> = {
  CSK: { border: 'border-yellow-500', header: 'bg-yellow-500/15' },
  KKR: { border: 'border-purple-500', header: 'bg-purple-500/15' },
  MI: { border: 'border-sky-500', header: 'bg-sky-500/15' },
  RCB: { border: 'border-red-500', header: 'bg-red-500/15' },
  GT: { border: 'border-teal-500', header: 'bg-teal-500/15' },
  DC: { border: 'border-blue-500', header: 'bg-blue-500/15' },
  LSG: { border: 'border-cyan-500', header: 'bg-cyan-500/15' },
  PBKS: { border: 'border-red-600', header: 'bg-red-600/15' },
  RR: { border: 'border-pink-500', header: 'bg-pink-500/15' },
  SRH: { border: 'border-orange-500', header: 'bg-orange-500/15' },
}

// Display order for the live wall (kept deterministic for all 10 teams).
export const TEAM_DISPLAY_ORDER: Record<string, number> = {
  CSK: 0,
  MI: 1,
  RCB: 2,
  KKR: 3,
  GT: 4,
  DC: 5,
  LSG: 6,
  PBKS: 7,
  RR: 8,
  SRH: 9,
}
