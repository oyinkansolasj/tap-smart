// The catalogue in use, so any screen's footer can say which card rules the phone has. App provides it.

import { createContext } from 'react';
import type { Catalogue } from './engine/types.ts';

export const CatalogueContext = createContext<Catalogue | null>(null);
