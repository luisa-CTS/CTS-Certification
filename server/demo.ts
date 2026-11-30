// Fallback used only when config/template.json is missing: the "Onboarding TEMPLATE" task names
// (2026-10-21) without descriptions. Parent links here are guesses; the exported template has the real ones.
import type { Priority, TemplateTask } from "../shared/types";

const P = (name: string, priority: Priority = null, parent: string | null = null): [string, Priority, string | null] =>
  [name, priority, parent];

const PLUMB = "Plumbing Basics";
const FAB = "Revit MEP Fabrication Parts";
const FUND = "Revit MEP Fundamentals Training";

const SNAPSHOT = [
  P("Welcome to the Team"), P("CTS Introduction"), P("Complete Onboarding Plan", "high"), P("CTS Mindset"),
  P("CTS Code of Conduct"), P("Effective Communication"), P("Personality Test"), P("ClickUp for Beginners"),
  P("CTS Communications & Collaboration Overview"), P("Always Start with Why - Simon Sinek"),
  P("Fake It Till You Make It - Dr. Amy Cuddy"), P("Extreme Ownership - Jocko Willink"), P("Good - Jocko Willink"),
  P("Google Drive - Document Management"), P("Teams (External), Zoom (Internal)"), P("Select Your Preferred Schedule"),
  P("Practice Time Tracking"), P("Send Introduction Message to CTS A-Team"), P("Mission, Vision, 5 Year Plan"),
  P("Confirm CTS Platforms Access"), P("The Power or Writing - Dr. Jordan Peterson"), P("Clickup - Task Management"),
  P("Who to reach out to when there's a need"), P("Practice Updating Tasks"), P("Review CTS Payroll Schedule"),
  P("Familiarize yourself with The Org Chart"), P("Builders Story"), P("Security & Confidentiality Overview"),
  P("Locate CTS A-Team Space & Relevant Links"), P("Add CTS Team Google Calendar"), P("Rippling Setup & Collaborator Onboarding"),
  P("Review CTS Handbook - The Blueprint"), P("Communicate with the team in onboarding channel"), P("Tips for Working Remote"),
  P("Onboarding SAT Training", "urgent"), P("Introduction to Revu Bluebeam"), P("CTS Naming Convention & Browser Organization"),
  P("CTS Standards Shop Drawings"), P("Roles and Responsibilities"), P("Revit Template Walkthrough"), P("CTS Production Meeting Lessons"),
  P(FUND), P("Module 1 – Revit Fundamentals & Navigation", null, FUND), P("Module 2 – Elements, Families & Parameters", null, FUND),
  P("Module 3 – MEP Systems & Pipe Modeling", null, FUND), P("Module 4 – Visibility, Filters & Documentation", null, FUND),
  P("Module 5 – Sheets & Deliverables", null, FUND), P("Module 6 – Final Assessment", null, FUND),
  P("Revit MEP Families"), P("Enroll in Revit MEP Families Course", null, "Revit MEP Families"),
  P("Create Check Valve Family (4\" & 6\")", null, "Revit MEP Families"),
  P(FAB), P("Subtask 1: Open the MEP Fabrication Parts Palette in Revit", null, FAB),
  P("Subtask 2: Evaluate Fabrication Part Properties", null, FAB), P("Subtask 3: Design to Fabrication", null, FAB),
  P("Subtask 4: Placing an MEP Fabrication Hanger", null, FAB), P("Subtask 5: Review different connections types", null, FAB),
  P("1. Evolve Mechanical - First Steps"), P("2. Evolve Mechanical - Fundamentals"), P("3. Evolve Mechanical - Quick Tools"),
  P("3.1. Evolve Quick Tools Core", null, "3. Evolve Mechanical - Quick Tools"),
  P("3.2. Evolve Quick Tools Mechanical", null, "3. Evolve Mechanical - Quick Tools"),
  P("4. Evolve Mechanical - Supports"), P("4.1. Evolve Supports Core", null, "4. Evolve Mechanical - Supports"),
  P("4.2. Evolve Supports RFA systems", null, "4. Evolve Mechanical - Supports"),
  P("4.3. Evolve Supports Mechanical", null, "4. Evolve Mechanical - Supports"),
  P("5. Evolve Mechanical - Sleeves"), P("6. Evolve Mechanical - Spools, Prefabrication"),
  P("7. Evolve Mechanical - Layout Points, Trimble Points"), P("8. Evolve Annotation - Tags"),
  P(PLUMB), P("Subtask 1: Introduction to Plumbing in AEC", null, PLUMB), P("Subtask 2: Basic Plumbing Concepts", null, PLUMB),
  P("Subtask 3: Common Plumbing Fixtures & Ventilation", null, PLUMB), P("Subtask 4: Plumbing Codes & Reading Design Documents", null, PLUMB),
  P("Subtask 5: Modeling Plumbing Systems in Revit", null, PLUMB), P("Subtask 6: Quality Control (QC) and Review Checklist", null, PLUMB),
  P("Subtask 7: Fixture Units (DFU/WSFU) & Pipe Sizing", null, PLUMB), P("Subtask 8: Backflow Prevention & Backwater Valves", null, PLUMB),
  P("Subtask 9: Trap Seals & Cleanout Requirements", null, PLUMB), P("Subtask 10: Plumbing Clash Detection Workflow", null, PLUMB),
  P("Submittal Review"), P("Quality Check Training Day - In project"),
  P("W2.1 Area 10 Kickoff & Document Review"), P("W2.2 Model Setup: Your Training File"), P("W2.3 Worksets Setup"),
  P("W2.4 Browser Organization"), P("W2.5 Prepare Your Working Views"), P("W2.6 Load the CTS Fabrication Database"),
  P("W2.7 Plan Your Modeling Task"), P("W2.8 Model Area 10 Mechanical Piping", "high"), P("W2.9 Build the Fabrication QA Schedule"),
  P("W2.10 Week 2 Delivery: One Plan Sheet"),
  P("W3.1 Plumbing and Process Piping Basics"), P("W3.2 Model Area 10 Plumbing", "high"), P("W3.3 Model Supports with ITM Hangers", "high"),
  P("W3.4 Generate Field Points (eV / GTP)"), P("W3.5 Navisworks Setup"), P("W3.6 Run the Clash Test"), P("W3.7 Week 3 Delivery"),
  P("W4.1 Scope Information Planning"), P("W4.2 Create the Package View Templates"), P("W4.3 Prepare the Delivery Views"),
  P("W4.4 Prepare the Eight Sheets", "high"), P("W4.5 Build the Package Schedules"), P("W4.6 Detailing: Tags, Dimensions, Notes, Legends", "high"),
  P("W4.7 Create the BOM"), P("W4.8 Final Model QC"), P("W4.9 Export and Submit"), P("W4.10 30-Day Gate Review", "urgent"),
];

export function demoTemplate(): TemplateTask[] {
  const idOf = (name: string) => "demo-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return SNAPSHOT.map(([name, priority, parent], i) => ({
    id: idOf(name),
    name,
    description: "",
    priority,
    category: null,
    day: null,
    parentId: parent ? idOf(parent) : null,
    orderindex: i,
    url: "https://app.clickup.com/9014580481/v/li/901421142999",
  }));
}
