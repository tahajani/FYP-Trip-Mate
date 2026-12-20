import { ImageSourcePropType } from 'react-native';

export type Destination = {
  slug: string;
  name: string;
  region: string;
  emoji: string;
  color: string; // fallback background jab photo na ho
  image?: ImageSourcePropType;
  landmark?: string; // what the photo shows, used as its caption
  blurb: string;
  highlights: string[];
  tags: string[]; // INTERESTS keys, used for the personal match
};

// Highlights are well-known places; the live top picks come from the seeded OSM data.
export const DESTINATIONS: Destination[] = [
  {
    slug: 'islamabad',
    name: 'Islamabad',
    region: 'Islamabad Capital Territory',
    emoji: '🏔️',
    color: '#0f766e',
    image: require('../../assets/destinations/islamabad.jpg'),
    landmark: 'Pakistan Monument',
    blurb: 'A green capital at the foot of the Margalla Hills, with viewpoints, trails and calm city life.',
    highlights: ['Faisal Mosque', 'Daman-e-Koh', 'Pakistan Monument'],
    tags: ['religious', 'viewpoints', 'nature_parks', 'outdoor_adventure', 'museums_art'],
  },
  {
    slug: 'lahore',
    name: 'Lahore',
    region: 'Punjab',
    emoji: '🕌',
    color: '#b45309',
    image: require('../../assets/destinations/lahore.jpg'),
    landmark: 'Badshahi Mosque',
    blurb: 'The cultural heart of Pakistan: Mughal monuments, old city lanes and legendary food streets.',
    highlights: ['Badshahi Mosque', 'Lahore Fort', 'Food Street'],
    tags: ['history_heritage', 'religious', 'food_cafes', 'shopping_markets', 'nature_parks'],
  },
  {
    slug: 'karachi',
    name: 'Karachi',
    region: 'Sindh',
    emoji: '🏖️',
    color: '#115e59',
    image: require('../../assets/destinations/karachi.jpg'),
    landmark: 'Mazar-e-Quaid',
    blurb: 'A coastal metropolis with beaches, colonial architecture and a lively food scene.',
    highlights: ['Clifton Beach', 'Mohatta Palace', 'Frere Hall'],
    tags: ['waterfront_beach', 'history_heritage', 'museums_art', 'food_cafes', 'family_entertainment'],
  },
  {
    slug: 'multan',
    name: 'Multan',
    region: 'Punjab',
    emoji: '🏰',
    color: '#7c3aed',
    image: require('../../assets/destinations/multan.jpg'),
    landmark: 'Ghanta Ghar',
    blurb: 'The city of saints, known for shrines with blue tilework, an old fort and busy bazaars.',
    highlights: ['Shah Rukn-e-Alam Shrine', 'Multan Fort', 'Hussain Agahi Bazaar'],
    tags: ['religious', 'history_heritage', 'shopping_markets'],
  },
];
// photo for a city slug (trip cards, plan-trip city picker); undefined when the city has no photo
export const cityImage = (slug?: string | null) => DESTINATIONS.find((d) => d.slug === slug)?.image;
export const cityInfo = (slug?: string | null) => DESTINATIONS.find((d) => d.slug === slug);
