// The tools listed on /tools. Edit this file, then run `npm run tools`.
//
// - Affiliate link: set `affiliateUrl`. It replaces `url` on the page and the card is labelled.
// - Referral link for account credits: set `referralUrl`. The card is labelled separately.
// - Discount code:  set `discount: { code: 'ABC', note: 'What it gives' }`.
// - `confirmed: false` marks a description Tamara has not checked yet. Fix the wording if
//   needed, then delete the line. The build lists the ones still waiting.

export type CategoryId = 'ai' | 'infra' | 'business' | 'leads' | 'content';

export type Category = { id: CategoryId; title: string };

export type Tool = {
    name: string;
    category: CategoryId;
    /** Square logo: an https URL or a path such as /images/tools/name.svg */
    logo: string;
    description: string;
    url: `https://${string}`;
    affiliateUrl?: `https://${string}`;
    referralUrl?: `https://${string}`;
    discount?: { code: string; note?: string };
    confirmed?: boolean;
};

export const categories: Category[] = [
    { id: 'business', title: 'Business & Productivity' },
    { id: 'leads', title: 'Lead Generation' },
    { id: 'content', title: 'Content Creation' },
    { id: 'ai', title: 'AI & Coding' },
    { id: 'infra', title: 'Development & Infrastructure' },
];

const simpleIcon = (slug: string) => `https://cdn.simpleicons.org/${slug}`;
// For brands Simple Icons does not carry.
const lobeIcon = (slug: string) => `https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1/icons/${slug}.svg`;

export const tools: Tool[] = [
    {
        name: 'ChatGPT', category: 'ai', logo: lobeIcon('openai'), url: 'https://chatgpt.com/',
        description: 'My partner for brainstorming, talking things through and planning.',
    },
    {
        name: 'Claude', category: 'ai', logo: simpleIcon('claude'), url: 'https://claude.ai/',
        description: 'Claude Code helps me develop my software, including this website.',
    },
    {
        name: 'LangGraph', category: 'ai', logo: simpleIcon('langgraph'), url: 'https://www.langchain.com/langgraph',
        description: 'For building AI systems where several agents work together.',
    },
    {
        name: 'Langfuse', category: 'ai', logo: lobeIcon('langfuse-color'), url: 'https://langfuse.com/',
        description: 'Shows me what my AI agents are doing, step by step.',
    },
    {
        name: 'Neon', category: 'infra', logo: simpleIcon('neon'), url: 'https://neon.com/',
        description: 'The Postgres database behind many of my projects.',
    },
    {
        name: 'Vercel', category: 'infra', logo: simpleIcon('vercel'), url: 'https://vercel.com/',
        description: 'This website is hosted on it.',
    },
    {
        name: 'Clerk', category: 'infra', logo: simpleIcon('clerk'), url: 'https://clerk.com/',
        description: 'Takes care of sign-ups and logins in my apps.',
        confirmed: false,
    },
    {
        name: 'Resend', category: 'infra', logo: simpleIcon('resend'), url: 'https://resend.com/',
        description: 'Delivers the messages from the contact form on this site.',
    },
    {
        name: 'Todoist', category: 'business', logo: simpleIcon('todoist'), url: 'https://www.todoist.com/',
        description: 'Where my to-dos live, so my head doesn’t have to hold them.',
        confirmed: false,
    },
    {
        name: 'Google Drive', category: 'business', logo: simpleIcon('googledrive'), url: 'https://drive.google.com/',
        description: 'Home for my documents and files.',
        confirmed: false,
    },
    {
        name: 'Cal.com', category: 'business', logo: simpleIcon('caldotcom'), url: 'https://cal.com/',
        affiliateUrl: 'https://refer.cal.com/tamara-codes-nca5',
        description: 'Lets people book a time with me without the back-and-forth.',
        confirmed: false,
    },
    {
        name: 'OBS Studio', category: 'content', logo: simpleIcon('obsstudio'), url: 'https://obsproject.com/',
        description: 'For recording my screen and going live.',
        confirmed: false,
    },
    {
        name: 'CapCut', category: 'content', logo: lobeIcon('capcut'), url: 'https://www.capcut.com/',
        description: 'Where my videos get cut and captioned.',
        confirmed: false,
    },
    {
        name: 'treg', category: 'leads', logo: 'https://treg.to/favicon.svg', url: 'https://treg.to/',
        affiliateUrl: 'https://go.treg.to/tamara-codes',
        description: 'How I find potential customers. It’s one API that connects my agent to all kinds of tools and supercharges it.',
    },
    {
        name: 'Composio', category: 'ai', logo: 'https://composio.dev/favicon.svg', url: 'https://composio.dev/',
        description: 'Gives my AI agents ready-made connections to apps like Google Drive, Gmail and many more.',
    },
    {
        name: 'Expo', category: 'infra', logo: simpleIcon('expo'), url: 'https://expo.dev/',
        description: 'What my mobile apps are built with.',
        confirmed: false,
    },
    {
        name: 'Fly.io', category: 'infra', logo: simpleIcon('flydotio'), url: 'https://fly.io/',
        description: 'Home for backends that need to keep running.',
        confirmed: false,
    },
    {
        name: 'Docker', category: 'infra', logo: simpleIcon('docker'), url: 'https://www.docker.com/',
        description: 'Packs up my backends so they run the same everywhere.',
        confirmed: false,
    },
    {
        name: 'FastAPI', category: 'infra', logo: simpleIcon('fastapi'), url: 'https://fastapi.tiangolo.com/',
        description: 'My pick for building APIs in Python.',
        confirmed: false,
    },
    {
        name: 'Apify', category: 'leads', logo: 'https://apify.com/icon0.svg', url: 'https://apify.com/',
        description: 'Like treg, it helps me find clients and leads, by scraping LinkedIn, Facebook, TikTok and more.',
    },
    {
        name: 'Stripe', category: 'business', logo: simpleIcon('stripe'), url: 'https://stripe.com/',
        description: 'For getting paid online.',
        confirmed: false,
    },
    {
        name: 'Wispr Flow', category: 'business', logo: 'https://cdn.prod.website-files.com/682f84b3838c89f8ff7667db/68d27d1a8a10f417b5644527_flow-wc-v2.png', url: 'https://wisprflow.ai/',
        referralUrl: 'https://wisprflow.ai/r?TAMARA688',
        description: 'Lets me talk instead of type.',
        confirmed: false,
    },
    {
        name: 'ElevenLabs', category: 'content', logo: simpleIcon('elevenlabs'), url: 'https://elevenlabs.io/',
        description: 'Gives my projects a voice.',
        confirmed: false,
    },
    {
        name: 'Granola', category: 'business',
        logo: 'https://dubassets.com/programs/prog_1JQ9QE81X45KKEPGV1VQFPRQ4/logo_mc3WfOp',
        url: 'https://www.granola.ai/', affiliateUrl: 'https://go.granola.ai/tamara-codes',
        description: 'Turns meeting conversations and notes into clear summaries and action items.',
    },
    {
        name: 'Firecrawl', category: 'ai',
        logo: 'https://dubassets.com/programs/prog_1JRBWN6W45CGRX8M9K8RX122P/logo_TwFsocn',
        url: 'https://www.firecrawl.dev/', affiliateUrl: 'https://firecrawl.link/tamara-codes',
        description: 'Turns websites into clean data for AI agents and apps.',
    },
    {
        name: 'Zernio', category: 'content',
        logo: 'https://dubassets.com/programs/prog_1KQS5PPESGEBW3S5NVNBG1TDQ/logo_GSEzIc0',
        url: 'https://zernio.com/', affiliateUrl: 'https://zernio.link/tamara-codes',
        description: 'One API for publishing and scheduling posts across social platforms.',
    },
];
