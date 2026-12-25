'use client';

import { Calendar, type EventClickArg, type EventInput } from '@fullcalendar/core';
import trLocale from '@fullcalendar/core/locales/tr';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import { useEffect, useRef, useState } from 'react';
import { addDays, loadCalendarItems, type CalendarItems } from '../lib/calendar-data';
import { ApiError } from '../lib/api';
import { formatRange, statusLabels } from '../lib/leave';
import { formatTime } from '../lib/shifts';

type Kind = 'leave' | 'shift' | 'holiday';
type Filters = Record<Kind, boolean>;
type Selected = { title: string; kind: Kind; detail: string } | null;

const kindLabels: Record<Kind, string> = { leave: 'İzinler', shift: 'Vardiyalar', holiday: 'Resmi tatiller' };

// Dağılım: izin (onaylı yeşil, bekleyen sarı), vardiya (mor), resmi tatil (kırmızı).
function toEvents(data: CalendarItems, filters: Filters): EventInput[] {
  const events: EventInput[] = [];
  if (filters.leave) {
    for (const r of data.leave) {
      const approved = r.status === 'approved';
      events.push({
        id: `leave-${r.id}`,
        title: `${r.employeeName} · ${r.leaveTypeName}`,
        start: r.startDate,
        end: addDays(r.endDate, 1),
        allDay: true,
        color: approved ? '#22c55e' : '#f59e0b',
        extendedProps: { kind: 'leave', detail: `${statusLabels[r.status]} · ${r.days} gün · ${formatRange(r.startDate, r.endDate)}` },
      });
    }
  }
  if (filters.shift) {
    for (const s of data.shifts) {
      events.push({
        id: `shift-${s.id}`,
        title: `${s.templateName} · ${s.employeeName}`,
        start: s.workDate,
        allDay: true,
        color: '#4f46e5',
        extendedProps: { kind: 'shift', detail: `${formatTime(s.startTime)} – ${formatTime(s.endTime)} · ${s.employeeName}` },
      });
    }
  }
  if (filters.holiday) {
    for (const h of data.holidays) {
      events.push({
        id: `holiday-${h.id}`,
        title: h.name,
        start: h.date,
        allDay: true,
        color: '#ef4444',
        extendedProps: { kind: 'holiday', detail: 'Resmi tatil' },
      });
    }
  }
  return events;
}

// NexLink (FullCalendar 6.1.9) takvimi. Veri, görünen aralığa göre yüklenir; filtreler yeniden çizer.
export function CalendarView({ token }: { token: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<Calendar | null>(null);
  const rawRef = useRef<CalendarItems | null>(null);
  const filtersRef = useRef<Filters>({ leave: true, shift: true, holiday: true });
  const [filters, setFilters] = useState<Filters>(filtersRef.current);
  const [selected, setSelected] = useState<Selected>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const calendar = new Calendar(containerRef.current, {
      plugins: [dayGridPlugin, listPlugin],
      locale: trLocale,
      initialView: 'dayGridMonth',
      firstDay: 1,
      height: 'auto',
      headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,listMonth' },
      buttonText: { today: 'Bugün', month: 'Ay', listMonth: 'Liste' },
      events: (info, success, failure) => {
        const from = info.startStr.slice(0, 10);
        const to = addDays(info.endStr.slice(0, 10), -1);
        loadCalendarItems(token, from, to)
          .then((data) => {
            rawRef.current = data;
            setLoadError(null);
            success(toEvents(data, filtersRef.current));
          })
          .catch((err: unknown) => {
            setLoadError(err instanceof ApiError ? err.message : 'Takvim verisi yüklenemedi.');
            failure(err instanceof Error ? err : new Error('Takvim verisi yüklenemedi.'));
          });
      },
      eventClick: (arg: EventClickArg) => {
        const props = arg.event.extendedProps as { kind: Kind; detail: string };
        setSelected({ title: arg.event.title, kind: props.kind, detail: props.detail });
      },
    });
    calendar.render();
    calendarRef.current = calendar;
    return () => {
      calendar.destroy();
      calendarRef.current = null;
    };
  }, [token]);

  function toggle(kind: Kind) {
    const next = { ...filtersRef.current, [kind]: !filtersRef.current[kind] };
    filtersRef.current = next;
    setFilters(next);
    // Ham veri zaten elde; yalnızca olaylar yeniden hesaplanır.
    const calendar = calendarRef.current;
    if (calendar && rawRef.current) {
      calendar.removeAllEvents();
      calendar.addEventSource(toEvents(rawRef.current, next));
    }
  }

  return (
    <div className="row g-3">
      <div className="col-xl-9">
        <div className="card">
          <div className="card-header d-flex flex-wrap align-items-center justify-content-between gap-2 border-0 pb-0">
            <h6>Takvim</h6>
            <div className="d-flex flex-wrap gap-3">
              {(Object.keys(kindLabels) as Kind[]).map((k) => (
                <div key={k} className="form-check mb-0">
                  <input
                    id={`cal-${k}`}
                    className="form-check-input"
                    type="checkbox"
                    checked={filters[k]}
                    onChange={() => toggle(k)}
                  />
                  <label htmlFor={`cal-${k}`} className="form-check-label small">
                    {kindLabels[k]}
                  </label>
                </div>
              ))}
            </div>
          </div>
          <div className="card-body">
            {loadError && (
              <div className="alert alert-danger py-2 small" role="alert">
                {loadError}
              </div>
            )}
            <div ref={containerRef} />
          </div>
        </div>
      </div>
      <div className="col-xl-3">
        <div className="card h-100">
          <div className="card-header border-0 pb-0">
            <h6>Seçili kayıt</h6>
          </div>
          <div className="card-body">
            {selected ? (
              <>
                <div className="fw-semibold mb-1">{selected.title}</div>
                <div className="small text-body-secondary mb-2">{kindLabels[selected.kind]}</div>
                <p className="mb-0">{selected.detail}</p>
              </>
            ) : (
              <p className="text-body-secondary mb-0">Ayrıntı görmek için takvimde bir kayda tıklayın.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
