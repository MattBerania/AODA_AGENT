import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app.component.html',
})
export class AppComponent {
  title = 'Synthetic Approvals';
  logoUrl = '/assets/logo.svg';
  requests: { id: number; name: string }[] = [];
}
