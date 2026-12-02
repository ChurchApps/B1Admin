import React from "react";
import { Link } from "react-router-dom";
import { Locale, DateHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import { useSunday } from "../useSunday";
import { hasPlansEditAccess } from "../../helpers";
import { WorshipDayHelper } from "../../helpers/WorshipDayHelper";
import "../sunday.css";

const clock = (start: Date | null | undefined, extraSeconds: number) => {
  if (!start || Number.isNaN(start.getTime())) return "";
  const d = new Date(start);
  d.setSeconds(d.getSeconds() + extraSeconds);
  return d.toLocaleTimeString(DateHelper.locale, { hour: "numeric", minute: "2-digit" });
};

const prettyWhen = (date?: Date | string | null, start?: Date | null) => {
  const d = date ? new Date(date) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const weekday = d.toLocaleDateString(DateHelper.locale, { weekday: "long" });
  const rest = d.toLocaleDateString(DateHelper.locale, { month: "long", day: "numeric" });
  const time = start && !Number.isNaN(start.getTime()) ? clock(start, 0) : "";
  return [weekday, rest, time].filter(Boolean).join(" · ");
};

/** `label`: the church's name for this card (dashboard customization), shown ahead of the service date. */
export const SundayService: React.FC<{ label?: string }> = ({ label }) => {
  const sunday = useSunday();
  const data = sunday.data;
  // Placeholder data stands in while the first load runs; don't read it as "nothing planned".
  const loading = sunday.isPending || sunday.isPlaceholderData;
  const plan = data?.plan;
  const hasAnything = !!(plan || (data?.inRoom || 0) > 0 || (data?.serving.length || 0) > 0 || (data?.guests.length || 0) > 0 || (data?.rooms.length || 0) > 0);
  const hasLive = (data?.inRoom || 0) > 0 || (data?.serving.length || 0) > 0 || (data?.guests.length || 0) > 0 || (data?.rooms.length || 0) > 0;
  const canPlans = hasPlansEditAccess();
  const canPeople = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const canAttendance = UserHelper.checkAccess(Permissions.attendanceApi.attendance.view) || UserHelper.checkAccess(Permissions.attendanceApi.attendance.viewSummary) || UserHelper.checkAccess(Permissions.attendanceApi.services.edit);
  const hintLinks = [
    canPeople && <Link key="people" to="/people">{Locale.label("components.wrapper.ppl", "People")}</Link>,
    canAttendance && <Link key="attendance" to="/attendance">{Locale.label("components.wrapper.att", "Attendance")}</Link>,
    canPlans && <Link key="plans" to="/serving/plans">{Locale.label("components.wrapper.plans", "Plans")}</Link>
  ].filter(Boolean);
  const day = WorshipDayHelper.name();
  const title = plan?.name || Locale.label("dashboard.sunday.thisDay", "This {day}").replace("{day}", day);
  const series = [plan?.providerPlanName, plan?.notes].filter(Boolean).join(" · ");
  const recap = !!data?.recap;
  const live = !!data?.live;
  const servingLabel = live ? Locale.label("dashboard.sunday.servingThisHour", "Serving this hour") : Locale.label("dashboard.sunday.servingDay", "Serving {day}").replace("{day}", day);
  const guestLabel = recap ? Locale.label("dashboard.sunday.firstTimeLastDay", "First time last {day}").replace("{day}", day) : Locale.label("dashboard.sunday.firstTime", "First time");

  return (
    <div className={"om-sunday" + (hasLive ? " has-live" : "")} data-testid="sunday-home">
      <section className="om-bulletin">
        <p className="om-eyebrow" data-testid="sunday-eyebrow">{[label, prettyWhen(data?.focusDate, data?.planStart) || (label ? "" : Locale.label("components.wrapper.dash", "Sunday"))].filter(Boolean).join(" · ")}</p>
        <h1 className="om-sermon">
          {plan?.id && data?.canOpenPlan
            ? <Link to={"/serving/plans/" + plan.id}>{title}</Link>
            : title}
        </h1>
        {series
          ? <p className="om-series">{series}</p>
          : !hasAnything && !loading && <p className="om-series">{Locale.label("dashboard.sunday.thisWeeksService", "This week's service will live here.")}</p>}
        {loading
          ? <p className="om-quiet" data-testid="sunday-loading">{Locale.label("common.loading")}</p>
          : data?.order && data.order.length > 0
            ? (
              <ol className="om-order">
                {data.order.map((item, i) => (
                  <li key={i} className={item.now ? "now" : undefined}>
                    <span className="om-mm">{clock(data.planStart, item.startSeconds) || "—"}</span>
                    <span className="om-what">{item.label}</span>
                  </li>
                ))}
              </ol>
            )
            : (
              <p className="om-quiet">
                {hasAnything
                  ? Locale.label("dashboard.sunday.noOrder", "No order of service on this plan.")
                  : Locale.label("dashboard.sunday.noPlan", "No service planned this week.")}
                {canPlans && (
                  <>
                    {" "}
                    <Link to="/serving/plans">{Locale.label("components.wrapper.plans", "Plans")}</Link>
                  </>
                )}
              </p>
            )}
        {!hasLive && !loading && (
          <p className="om-quiet" data-testid="sunday-live-hint">
            {data?.isSunday
              ? Locale.label("dashboard.sunday.liveHintSunday", "Who is in the room, who is serving, and who just walked in will show here once check-in and serving are in use.")
              : Locale.label("dashboard.sunday.liveHint", "Who was in the room last {day} and first-time households show here through the week.").replace("{day}", day)}
            {hintLinks.map((link, i) => <React.Fragment key={i}>{i === 0 ? " " : " · "}{link}</React.Fragment>)}
          </p>
        )}
      </section>

      {hasLive && (
        <section className="om-live">
          {(data?.inRoom || 0) > 0 && (
            <div>
              {live && <div className="om-pulse"><i /> {Locale.label("dashboard.sunday.live", "Live")}</div>}
              {recap && <p className="om-eyebrow">{Locale.label("dashboard.sunday.lastDay", "Last {day}").replace("{day}", day)}</p>}
              <div className="om-in-room">{data?.inRoom}<span>{Locale.label("dashboard.sunday.inTheRoom", "in the room")}</span></div>
              {data?.split && <p className="om-split">{data.split}</p>}
            </div>
          )}

          {(data?.serving.length || 0) > 0 && (
            <div>
              <h3>{servingLabel}</h3>
              <div className="om-people">
                {data!.serving.map((p) => (
                  <div className="om-person" key={p.personId + p.role}>
                    <Link to={"/people/" + p.personId}>{p.name}</Link>
                    <span className="om-role">{p.role}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(data?.guests.length || 0) > 0 && (
            <div>
              <h3>{guestLabel}</h3>
              <div className="om-guests">
                {data!.guests.map((g) => (
                  g.href
                    ? <Link key={g.key} className={"om-chip" + (g.first ? " first" : "")} to={g.href}>{g.label}</Link>
                    : <span key={g.key} className={"om-chip" + (g.first ? " first" : "")}>{g.label}</span>
                ))}
              </div>
            </div>
          )}

          {(data?.rooms.length || 0) > 0 && (
            <div>
              <h3>{Locale.label("dashboard.sunday.rooms", "Rooms")}</h3>
              <div className="om-rooms">
                {data!.rooms.map((r) => {
                  const cap = r.capacity && r.capacity > 0 ? r.capacity : undefined;
                  const pct = cap ? Math.min(100, Math.round((r.count / cap) * 100)) : 0;
                  return (
                    <div className="om-room" key={r.groupId}>
                      <span>{r.name}</span>
                      <span>{cap ? `${r.count} / ${cap}` : r.count}</span>
                      {cap && <div className="om-bar"><i style={{ width: pct + "%" }} /></div>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
