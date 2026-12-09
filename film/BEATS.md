# Beats — JB Farms Leave walkthrough (36 s, 1080 frames, 30 fps)

## Story
Who: Kemi Alabi (JB1004), Admin Assistant at JB Farms.
Want and cost: she needs Annual Leave for a family trip, until today the request lives in chats and paper notes that pile up and wait.
Turn (about 25 percent): she signs in with Quick Sign-In and the leave request becomes one tracked card.
Steps: she picks Annual Leave and 3 working days, so the balance and approval path update; she submits, so the same card lands in the Review Queue; Ngozi Obi approves it, so its badge turns Approved.
Payoff: Reports shows the approved days counted, the pending queue smaller, and the same request card, now Approved, resting on the Reports ground where the paper pile sat at the start.

One sentence: Kemi wants time off until the request is one card, then she submits it, her supervisor approves it, so Reports counts it.

Concept: one task, start to finish, because the brief is literally one flow from sign-in to report; rejected: before and after (splits the artefact), the number (Reports is the payoff, not the spine).

## Devices
Signature: one leave request card (white, forest dot, Kemi Alabi, Annual Leave, 3 days) that is created, submitted, approved and counted. It opens small on the login card, grows through Apply, flies to Approvals, and lands in Reports.
Opening: the JB Farms leaf mark draws in on the login ground while the request card slides in already moving (kit Words rise, approach).
Type treatment: Inter 500, sentence case, one line at a time, Words rise and Build; one accent word at most per line.
Joins: carried card (MorphBox style hand-built travel), dive into the card for Apply macro, cause and effect on Submit and Approve presses (kit Button pressAt, Cursor), chart draw as the spectacle.
Spectacle: the dual-spline Reports chart draws itself and the pie closes, 1.8 s, labels at 32 px or more.
Ending: lockup grows from the approved card: leaf mark plus JB Farms Limited, line Leave, approved and counted, 2.2 s, music only.
Library pieces: Words and Build (type), Cursor and Button (UI action), Card and Chip and Row (UI), Camera push-ins. Hand-built UI mirrors the branch's real screens.

## World
Ground #F2F7F3 flat, ink #11241C, accent #1B6546, gold #D99B08 for pending only, teal #0F8479 for pool only, Inter, radius 18, soft shadow from above, one texture family: fine leaf dots on the ground edge.

## Beats
| frames | time | composition | viewer sees | move | joins next by | sound |
|---|---|---|---|---|---|---|
| 0-90 | 0.0-3.0 | centred card, ground wide | JB Farms login card, leaf mark, Sign in title | card rises with approach, mark draws, slow push | card carries into Quick Sign-In close-up | music enters |
| 90-210 | 3.0-7.0 | macro, left card | Quick Sign-In grid: General Manager Adebayo Falana JB1059, HR Manager Adaeze Okafor JB1001, HR Officer Mia Torres JB1007, Dept Manager Olumide Bakare JB1009, Supervisor Bola Adeyemi JB1010, Employee Kemi Alabi JB1004; 59 staff dropdown line | camera pushes to Employee tile, cursor arcs and presses it | pressed tile grows into the welcome bar | soft tap on press |
| 210-270 | 7.0-9.0 | centred line over card | Welcome, Kemi Alabi and her request card born | Words rise, card scales from the tile | card dives into Apply | music lift |
| 270-450 | 9.0-15.0 | Apply form, one panel | New Leave Request: Annual Leave tile selected, Sick, Casual, Exam tiles quiet; start date and 3 days preset; balance bar moves | tiles arrive in compressing stagger, cursor picks Annual, picks 3 days | summary card slides from the form | taps on picks |
| 450-570 | 15.0-19.0 | right summary macro | Request Summary: balance left bar, Approval Path Supervisor, Manager, HR Manager; Submit Leave Request button | cursor presses Submit, button becomes the request card with Pending badge | card flies to Review Queue | tap, then quiet |
| 570-750 | 19.0-25.0 | Review Queue card | Kemi Alabi, Admin Assistant, Admin; Annual Leave, 3 working days, Family trip; Awaiting supervisor; Approve and Reject | card lands, camera pushes, cursor presses Approve, badge flips to Approved with a check | approved card shrinks and travels to Reports | tap on approve |
| 750-960 | 25.0-32.0 | Reports wide, then chart macro | Usage and Balances: four botanical KPI cards (Approved Days, Active Staff 59, Pending Queue, Pool Remaining) with sparklines; Leave Activity Analytics dual spline (approved green, pending gold, W1 to W4); Leave Analytics pie with Annual, Sick, Casual rows | KPI cards count and sparklines draw, spline draws as spectacle, pie slices close | approved card lands on the KPI row | music carries, no effect |
| 960-1080 | 32.0-36.0 | lockup from card | Approved card settles, leaf mark grows from its dot, JB Farms Limited, Leave, approved and counted | slow creep push, music decays | end | music only |

Poster frame: frame 900, the dual-spline chart drawn under the Approved badge card, green line rising, pie closed.

## Join test
| frame | last subject of A | first subject of B | carried | class | on beat |
|---|---|---|---|---|---|
| 90 | login card | Quick Sign-In grid on same card | the login card itself, large | carry subject | no |
| 210 | pressed Employee tile | Kemi request card | tile grows into card header | cause and effect | no |
| 270 | request card | Apply panel | camera dives into card, panel assembles round it | camera into object | no |
| 450 | Apply form | Request Summary | summary card slides from form edge | carry subject | no |
| 570 | submitted card with Pending | same card in Review Queue | same card, same size, travels | carry subject | no |
| 750 | Approved card | same card over Reports KPIs | same card travels and lands | carry subject | no |
| 960 | Approved card on Reports | leaf mark lockup | card dot grows into mark | shape match | music tail |

## Polish log
Motion pass 1: preview rendered; check showed 14.7 % still frames and a fragmented chart draw at the poster frame. Fixed the chart (clip reveal for the spline, conic pie), added a continuous camera push and live drift to every panel, added a travelling dot on the spline, and varied headline arrivals (rise, blur, scale).
Motion pass 2: re-check showed stillness down to 5.9-7.5 %, no dead stops, 0 empty frames, 0 unpainted regions. Kept the Apply reading hold (balance bar now animates across the whole beat, approval-path chips stagger in at frames 356-404); the check still flags that hold as sparse, which is the intended read time for the form.
Bug pass 1: full-size stills at frames 400, 840 and 900 checked; chart fragments fixed, stray cursor after the Apply press removed, scene overlap at joins shortened from 16 to 8 frames so old and new panels do not sit inside each other.
Bug pass 2: join image at frame 570 checked frame by frame; the request card stays centred and large through the move, no empty frame, no clipped text. Hand-built UI note: no library UI piece reproduces this app's real screens (Quick Sign-In grid, Apply tiles, Review Queue, botanical Reports), so the panels are hand-built from the branch source with kit Words, live, creep, at and keys; that is why check counts 0 library imports.
Effort marks: idle life on cards, local press reactions, specific seeded content, designed ground, sound on picture, bespoke carried joins, optics by camera push, one surprise (badge flip into chart dot).
