# Group Names System

A reusable system for displaying groups of names as badges with overflow handling and tooltips.

## Components

### GroupBadges
The main component for displaying a group of names as badges with overflow handling.

```tsx
import { GroupBadges } from '@/components/group-names'

// Basic usage
<GroupBadges names={['Client A', 'Client B', 'Client C']} />

// With custom configuration
<GroupBadges 
  names={clientNames}
  maxVisible={3}
  tooltipTitle="Remaining Clients:"
  emptyText="No clients"
  badgeClassName="custom-badge-class"
  moreBadgeClassName="custom-more-badge-class"
/>
```

### GroupTooltips
The tooltip component used internally by GroupBadges.

## Hooks

### useGroupTooltips
Hook for managing tooltip state and interactions.

```tsx
import { useGroupTooltips } from '@/hooks/group-names'

const { groupTooltipData, handleGroupMouseEnter, handleGroupMouseLeave } = useGroupTooltips()
```

## Utilities

### Name Extractors
Utility functions for extracting names from different object types.

```tsx
import { extractClientNames, extractProjectNames, extractNames, extractNamesWithFunction } from '@/utils/group-names'

// Extract client names
const clientNames = extractClientNames(clients)

// Extract project names
const projectNames = extractProjectNames(projects)

// Extract names from any object with a name property
const projectNames = extractNames(projects, 'name')

// Extract names with custom function
const userNames = extractNamesWithFunction(users, user => user.full_name)
```

## Usage Examples

### Displaying Client Names
```tsx
import { GroupBadges, extractClientNames } from '@/components/group-names'

<GroupBadges 
  names={extractClientNames(projectClients)}
  maxVisible={2}
  tooltipTitle="Remaining Clients:"
  emptyText="—"
/>
```

### Displaying Project Names
```tsx
import { GroupBadges, extractProjectNames } from '@/components/group-names'

<GroupBadges 
  names={extractProjectNames(clientProjects)}
  maxVisible={2}
  tooltipTitle="Remaining Projects:"
  emptyText="No projects"
/>
```

### Displaying User Project Names
```tsx
import { GroupBadges } from '@/components/group-names'

<GroupBadges 
  names={userProjects}
  maxVisible={3}
  tooltipTitle="Remaining Projects:"
  emptyText="No projects"
/>
```

### Custom Styling
```tsx
<GroupBadges 
  names={names}
  badgeClassName="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800"
  moreBadgeClassName="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-800 cursor-help"
/>
```

## Features

- ✅ Display multiple names as badges
- ✅ Overflow handling with "+X more" badge
- ✅ Tooltip for overflow items
- ✅ Customizable styling
- ✅ Type-safe name extraction
- ✅ Empty state handling
- ✅ Responsive design
- ✅ Dark mode support 