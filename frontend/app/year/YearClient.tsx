"use client";

// Your year (Life OS remake, planner reel): the year, week and day ladder on one page. The focus map is what the year is about, the goals
// count logged days towards it, this week's plan is the next step, and Today's habits and ring are the day.

import Link from "next/link";
import { HubPage } from "../../components/hub/HubKit";
import { YearGoals } from "../dashboard/dashboard/YearGoals";
import { FocusMap } from "./FocusMap";
import { WeekPlan } from "./WeekPlan";
import "../dashboard/dashboard/today.css";

export function YearClient() {
  return (
    <HubPage title="Your year">
      <div className="pearl-page pearl-rise year-page">
        <header>
          <h1 className="pearl-eyebrow m-0">Your year</h1>
          <p className="pearl-lede">What this year is about, the goals that count towards it, and this week&apos;s next step.</p>
        </header>
        <div className="year-grid bubbles-stagger">
          <FocusMap />
          <div className="year-side">
            <WeekPlan />
            <YearGoals />
          </div>
        </div>
        <Link href="/dashboard" className="pearl-link year-today">Back to Today</Link>
      </div>
    </HubPage>
  );
}
