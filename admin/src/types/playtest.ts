export type ViewportId =
    | 'desktop'
    | 'tablet'
    | 'mobile'
    | 'small-mobile';

export type PlaytestViewport = {
    id: ViewportId;
    label: string;
    width: number;
    height: number;
};

export const playtestViewports: PlaytestViewport[] = [
    {
        id: 'desktop',
        label: 'Desktop',
        width: 1280,
        height: 800,
    },
    {
        id: 'tablet',
        label: 'Tablet',
        width: 768,
        height: 1024,
    },
    {
        id: 'mobile',
        label: 'Mobile',
        width: 390,
        height: 844,
    },
    {
        id: 'small-mobile',
        label: 'Small mobile',
        width: 320,
        height: 568,
    },
];