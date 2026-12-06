# User guide

TestLedger has four roles. Everyone signs in at `/login`. The demo buttons on that page fill in the credentials for each role.

| Role | In one line |
|---|---|
| **Admin** | Runs the workspace: users, roles, every project. |
| **Test Lead** | Owns the test plan for their projects: writes cases, builds suites, starts runs and assigns work. |
| **Tester** | Executes what is assigned, records results and evidence, raises defects. |
| **Read-only** | Stakeholders (PMs, managers, clients) who need visibility without edit rights. |

## What each role can do

| Action | Admin | Test Lead | Tester | Read-only |
|---|:-:|:-:|:-:|:-:|
| View dashboard, cases, suites, runs, defects | ✅ | ✅ | ✅ | ✅ |
| Projects visible | all | member of | member of | member of |
| Create / edit projects, manage members | ✅ | ✅ | | |
| Delete projects | ✅ | | | |
| Create / edit / delete test cases, bulk actions, CSV import | ✅ | ✅ | | |
| Assign cases to testers | ✅ | ✅ | | |
| Create suites and run them | ✅ | ✅ | | |
| Execute tests, upload attachments | ✅ | ✅ | ✅ | |
| Raise and update defects | ✅ | ✅ | ✅ | |
| Comment on test cases | ✅ | ✅ | ✅ | |
| CSV export | ✅ | ✅ | ✅ | ✅ |
| Activity (audit) log | ✅ | ✅ | | |
| Manage users and roles | ✅ | | | |

Buttons for actions you can't perform are hidden or disabled. The API enforces the same rules, so calling it directly doesn't get around them.

---

## Getting around

- **Project switcher** (top bar): every page shows data for the selected project. The choice is remembered between visits.
- **Sidebar**: Dashboard, My work (if you can execute tests), Projects, Test cases, Test suites, Test runs, Defects, Activity log (admins and leads), Performance, Users (admins).
- **Theme toggle** (bottom left): light or dark. It follows your OS setting until you pick one.
- **Charts**: every dashboard card has a *Table* toggle that shows the numbers behind the chart.

---

## Admin

**Manage users** (*Users*)
1. Search or filter by role.
2. Change someone's role from the dropdown. Their open sessions are signed out, and they get the new role the next time they sign in.
3. Deactivate an account to block sign-in without deleting its history.

New people register themselves at `/register` and always start as **Tester**. Only an admin can promote them.

**Projects**: admins see every project, can create, edit and delete them, and can add or remove members from *Projects → (project) → Members*.

**Performance page**: shows live cache hit rates per namespace. *Run cache benchmark* compares building the dashboard straight from Postgres with reading it from Redis. *Reset counters* clears the statistics.

---

## Test Lead

### Set up a project
1. *Projects → New project*: give it a name, version and description.
2. Open the project and choose **Add members** to pick the testers and viewers who should see it.

### Write test cases
1. *Test cases → New test case*.
2. Fill in the title, description, pre-conditions and post-conditions.
3. Add steps. Each has an **action** and an **expected result**. Reorder them with ↑ ↓.
4. In the side panel, set priority, type, status (`draft` / `ready` / `deprecated`), an assigned tester, tags (press Enter after each) and suites.
5. Save. Every later edit creates a new **version**, and the *Versions* tab on the case shows each earlier snapshot.

**Bulk work.** In the list, tick cases (or the header checkbox for the whole page). A bar appears with: change priority or status, assign to a tester, add to a suite, delete.

**Import / export.** *Export CSV* downloads the current filtered list. *Import CSV* takes the same columns (`title, description, priority, type, status, preconditions, postconditions, tags, steps`; `id` is ignored, so an export can be re-imported into another project). Valid rows are imported, and invalid rows are listed with the row number and the reason.

**Finding cases.** Search matches the title, description and tags. Filters cover priority, type, status, tag, assignee and **last result** (for example, "everything that failed or was never run").

### Build and run a suite
1. *Test suites → New suite*, then **Add cases** to search and tick cases. A case can belong to several suites.
2. **Run suite**: name the run (for example, "Release 2.4.0 - Smoke"), optionally assign all cases to one tester, and set the environment.
3. The run opens in the **run workspace**: a progress bar, counts by status, and a row per case. Reassign individual rows with the assignee dropdown.
4. The run completes on its own when the last case is executed. You can also **Complete** it early or **Abort** it.

### Report
- **Suite report** tab: the latest result for every case in the suite, run history and linked defects.
- **Dashboard**: pass rate, a status donut, the 30-day trend, results by priority, coverage, tester workload and defect density.
- **Activity log**: who created, edited, executed or deleted what, filterable by type.

---

## Tester

### Find your work
**My work** lists every pending execution assigned to you across your projects, the cases you own in the current project, and recent activity. In a run, use the **Assigned to me** filter.

### Execute a test
1. Click **Execute** on a row (in a run, *My work*, or the case's own page for an ad-hoc execution).
2. For each step, choose *Passed / Failed / Blocked / Skipped* and note the actual result where it differs. The overall result is suggested from the steps (any failed step → *Failed*), and you can override it.
3. Add comments (build number, observations), the environment, and **attachments**: images, PDF, logs, CSV, JSON or ZIP, up to 5 files of 5 MB each.
4. **Save result**. For a failure, **Save & log defect** opens the defect form prefilled from the case title and your comments, already linked to this execution.

Made a mistake? Use **Re-test** on an executed row to record a new result. The previous result stays in the history.

### Defects
*Defects* lists every bug in the project. Filter by status or severity and move a defect through `open → in-progress → resolved → closed`. Each defect links back to the case and the execution it came from.

### History and discussion
On any case: the **Execution history** tab shows every result with who, when, how long and attachments. The **Comments** tab is for questions to the lead ("step 3 is ambiguous…").

---

## Read-only

A **View-only access** badge shows in the top bar. You can:

- browse the dashboard and switch chart cards to tables,
- open any case, suite report, run or defect in your projects,
- read execution history and comments,
- export the test case list to CSV.

Create, edit, execute and delete controls are hidden or disabled. Pages that are purely for editing (the case editor, *My work*, *Users*, *Activity log*) redirect to a "not allowed" page.

---

## Try it with the demo data

| As | Do this |
|---|---|
| **Tester** (`tester@testledger.dev`) | *My work* → execute one of the pending cases from "Release 2.4.0 - Smoke". Fail a step and log a defect. |
| **Test Lead** (`lead@testledger.dev`) | Open *Checkout & Payments Regression* → *Suite report*. Edit a case and check its *Versions* tab. Note that the *PayFlow* project isn't visible, because Neha isn't a member. |
| **Admin** (`admin@testledger.dev`) | Switch to *Performance Sandbox* (2,000 cases) and scroll the list. Run the cache benchmark. Change a user's role. |
| **Read-only** (`viewer@testledger.dev`) | Open the run workspace and notice the disabled *Execute* buttons. Try `/users` directly. |
