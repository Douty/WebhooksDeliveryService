import { Routes } from '@angular/router';
import { StoreFront } from './components/store-front/store-front';

export const routes: Routes = [
  { path: '', component: StoreFront },
  { path: '**', redirectTo: '' },
];
