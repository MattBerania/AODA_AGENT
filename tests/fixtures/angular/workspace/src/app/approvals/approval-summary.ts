import { Component, Input } from '@angular/core';

// Non-conventional file names: the explicit templateUrl is the evidence.
@Component({
  selector: 'app-approval-summary',
  standalone: true,
  templateUrl: "./summary-view.html",
  styleUrl: './summary-view.css',
})
export class ApprovalSummary {
  @Input() status = '';
}
