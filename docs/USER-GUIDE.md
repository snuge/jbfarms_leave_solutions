# JB Farms Leave Solutions — user guide

Three pages: sign in and find your way around (1), apply for and approve leave (2),
manage people, policy, and data (3). Print or export to PDF for sharing.

---

## Page 1 — Sign in and find your way around

### Who this is for

Everyone at JB Farms, from field staff to the General Manager. The system ships
with 59 staff profiles across 11 departments: Mill, Crushing, Plantations,
Admin, Security, Account, QC/QA, Store, Kernel Recovery, Facility, and Workshop.

### Signing in

1. Open the site link.
2. Enter your registration number (for example `JB1001`) and your password.
3. If you are told to set a new password, do it before anything else; the
   system keeps you on the settings screen until then.

### Roles: what you can see

- **Employee**: dashboard, apply for leave, your own applications, calendar.
- **Supervisor / Manager**: everything above, plus approving your team's
  requests and managing your team.
- **HR Officer / HR Manager**: all applications, all employees, imports,
  policy setup, and reports.
- **General Manager**: full oversight at the top of the chain.

### The dashboard

After sign-in you land on the dashboard: your leave balances, pending items,
team notices, and quick links. The sidebar walks through each area in order:
Dashboard, Apply, My Applications, Calendar, Approvals, Team, Employees,
Departments, Leave Types, Holidays, All Applications, Reports, Settings.
Unread notifications chime on entry unless you mute them in settings.

---

## Page 2 — Apply for leave, track it, approve it

### The five leave types and entitlements

| Type | Days | Notes |
| --- | --- | --- |
| Annual | 10, 15, or 20 (by tier) | Usable Jan to Dec. Apply to HR at least 2 weeks ahead. Approved by line manager and head of department. |
| Sick | 15 | Absence over 24 hours through ill health. Medical proof authenticated within the first 3 days. |
| Casual | 5 max, paid | Only while unconfirmed, or once confirmed annual leave is used up. |
| Study / Exam | 10 working days | On top of annual leave, includes re-sits. Needs line-manager and HOD approval. |
| Maternity | 60 working days | Full pay with a permanent appointment and 12 months continuous service at leave start; otherwise unpaid. |

The system enforces these rules itself: ineligible staff cannot pick maternity
leave, and casual leave is refused while annual balance remains.

### Applying

1. Open **Apply**, pick the leave type, dates, and reason, attach any required
   document (sick, exam, and maternity leave need proof).
2. Submit. The request goes to your line manager and head of department.
3. Track it under **My Applications**, with dates, status, and decisions.
4. The **Calendar** shows who is away and when, so teams plan cover.

### Approving (supervisors, managers, HR)

1. Open **Approvals**. Each request shows the staff member, type, dates,
   balance impact, and documents.
2. Approve or decline with a reason. The decision, documents, and progress are
   recorded on the request.
3. **All Applications** gives HR the full picture across every department.

### Leave letters

Approved leave can be turned into a printable leave letter from the request:
open the letter view and print. The letter carries the JB Farms header, the
reference, dates, and sign-off block, ready for the file.

---

## Page 3 — People, policy, data, and upkeep

### Managing people

- **Employees**: directory of all staff with reg numbers, departments, roles,
  supervisors, and status (Confirmed, Probation, Contract).
- **Import**: add many staff at once from a spreadsheet. Download the template
  first; columns include name, reg number (`JB` plus digits, auto-assigned when
  blank), email, title, department, role, supervisor, gender, status, date
  joined, and annual leave days. Bad rows are reported, not silently skipped.
- **Team / Departments**: see the chain (employee to supervisor to manager to
  HR to GM) and the department list.

### Policy setup

- **Leave Types**: the five handbook types with entitlements and document
  rules. **Holidays**: the yearly public-holiday list used when counting days.
- **Reports**: totals and breakdowns for planning and audits.
- **Settings**: your profile, password, and preferences such as sound.

### Data and troubleshooting

- Records, approvals, supporting documents, and notifications are stored in
  Supabase (Postgres + Auth + Storage) and sync across devices in real time.
- If a sync warning banner appears, check your internet connection and retry
  the last action.
- Forgotten reg numbers follow the `JB` plus digits pattern; HR can confirm
  them or reset a staff password from the employee directory.

### For the site owner (short technical note)

The code lives at `snuge/jbfarms_leave_solutions` (branch `main`) and deploys
from there. Every push is built and checked by GitHub Actions; the live site
is the Vercel project connected to that repo. Demo sign-in details are issued
by the site owner, not published here.
