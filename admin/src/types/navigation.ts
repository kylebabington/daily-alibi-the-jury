export type AdminPage =
    | 'dashboard'
    | 'case-library'
    | 'case-factory'
    | 'quality-control'
    | 'publishing-calendar'
    | 'playtest-lab'
    | 'screenshots'
    | 'analytics'
    | 'settings';

export interface NavigationItem {
    id: AdminPage;
    label: string;
    icon: string;
    description: string;
}

export interface NavigationGroup {
    label: string;
    items: NavigationItem[];
}

export const navigationGroups: NavigationGroup[] = [
    {
        label: 'Overview',
        items: [
            {
                id: 'dashboard',
                label: 'Dashboard',
                icon: '▦',
                description: 'Mystery operations overview',
            },
        ],
    },
    {
        label: 'Content',
        items: [
            {
                id: 'case-library',
                label: 'Case Library',
                icon: '▤',
                description: 'Browse and inspect mysteries',
            },
            {
                id: 'case-factory',
                label: 'AI Case Factory',
                icon: '✦',
                description: 'Build creative briefs and AI authoring prompts',
            },
            {
                id: 'quality-control',
                label: 'Quality Control',
                icon: '✓',
                description: 'Validate and review generated cases',
            },
            {
                id: 'publishing-calendar',
                label: 'Publishing Calendar',
                icon: '▣',
                description: 'Manage upcoming daily mysteries',
            },
        ],
    },
    {
        label: 'Development',
        items: [
            {
                id: 'playtest-lab',
                label: 'Playtest Lab',
                icon: '▷',
                description: 'Test mysteries without affecting live data',
            },
            {
                id: 'screenshots',
                label: 'Screenshots',
                icon: '▧',
                description: 'Capture and review game interfaces',
            },
        ],
    },
    {
        label: 'Performance',
        items: [
            {
                id: 'analytics',
                label: 'Analytics',
                icon: '▥',
                description: 'Player engagement and case performance',
            },
        ],
    },
    {
        label: 'System',
        items: [
            {
                id: 'settings',
                label: 'Settings',
                icon: '⚙',
                description: 'Command Center configuration',
            },
        ],
    },
];

export const navigationItems = navigationGroups.flatMap(
    (group) => group.items
);