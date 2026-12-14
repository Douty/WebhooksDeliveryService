import { Product } from '../models/product';

export const PRODUCTS: readonly Product[] = [
  {
    id: 1,
    name: 'A really cool computer',
    description: 'This computer can run all advanced tasks you need it to...',
    price: 1000,
  },
  {
    id: 2,
    name: 'Keyboard',
    description: 'Type emails efficiently with buttery smooth keystrokes...in style',
    price: 250,
  },
  {
    id: 3,
    name: '2x32 GB DDR5 RAM',
    description: 'Enough ram to run some AI models',
    price: 1500,
  },
  {
    id: 4,
    name: 'Power Supply',
    description: 'Steady, quiet power for every part in your build...with room to upgrade',
    price: 500,
  },
  {
    id: 5,
    name: 'Monitor',
    description: 'Crisp colors and buttery smooth motion for work, games and everything in between',
    price: 500,
  },
];
