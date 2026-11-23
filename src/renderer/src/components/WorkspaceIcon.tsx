import type { CSSProperties, JSX } from 'react'
import {
  BookOpen,
  Briefcase,
  Code2,
  Compass,
  Home,
  Layers,
  Rocket,
  Sparkles
} from 'lucide-react'
import type { WorkspaceIconId } from '@shared/types'

interface WorkspaceIconProps {
  icon: WorkspaceIconId
  className?: string
  style?: CSSProperties
}

export function WorkspaceIcon({
  icon,
  className = 'h-3.5 w-3.5',
  style
}: WorkspaceIconProps): JSX.Element {
  switch (icon) {
    case 'briefcase':
      return <Briefcase className={className} style={style} aria-hidden="true" />
    case 'code':
      return <Code2 className={className} style={style} aria-hidden="true" />
    case 'book':
      return <BookOpen className={className} style={style} aria-hidden="true" />
    case 'compass':
      return <Compass className={className} style={style} aria-hidden="true" />
    case 'sparkles':
      return <Sparkles className={className} style={style} aria-hidden="true" />
    case 'home':
      return <Home className={className} style={style} aria-hidden="true" />
    case 'rocket':
      return <Rocket className={className} style={style} aria-hidden="true" />
    case 'layers':
    default:
      return <Layers className={className} style={style} aria-hidden="true" />
  }
}
