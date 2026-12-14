import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { WaveBackground } from './components/wave-background/wave-background';

@Component({
  imports: [RouterOutlet, WaveBackground],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {}
