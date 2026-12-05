-- Ticket Sistemi — tam veritabanı şeması (PostgreSQL)
-- Uygulama ilk açılışta bu tabloları kendisi oluşturur (lib/bootstrap.js); bu dosya teslim/inceleme içindir.
-- Elle kurulum: psql "$DATABASE_URL" -f database/schema.sql


-- Name: agents; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.agents (
    id integer NOT NULL,
    name character varying(80) NOT NULL,
    email character varying(120),
    department character varying(50),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    user_id integer
);

-- Name: agents_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.agents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: agents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.agents_id_seq OWNED BY public.agents.id;

-- Name: announcements; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.announcements (
    id integer NOT NULL,
    message character varying(300) NOT NULL,
    level character varying(10) DEFAULT 'info'::character varying NOT NULL,
    starts_at timestamp without time zone DEFAULT now() NOT NULL,
    ends_at timestamp without time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: announcements_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.announcements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: announcements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.announcements_id_seq OWNED BY public.announcements.id;

-- Name: app_migrations; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.app_migrations (
    name character varying(100) NOT NULL,
    applied_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: app_state; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.app_state (
    key character varying(60) NOT NULL,
    value text
);

-- Name: asset_history; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.asset_history (
    id integer NOT NULL,
    asset_id integer NOT NULL,
    from_user integer,
    to_user integer,
    changed_by integer,
    note character varying(300),
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: asset_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.asset_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: asset_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.asset_history_id_seq OWNED BY public.asset_history.id;

-- Name: asset_tickets; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.asset_tickets (
    id integer NOT NULL,
    asset_id integer NOT NULL,
    ticket_id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: asset_tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.asset_tickets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: asset_tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.asset_tickets_id_seq OWNED BY public.asset_tickets.id;

-- Name: assets; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.assets (
    id integer NOT NULL,
    asset_tag character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    type character varying(50) NOT NULL,
    brand character varying(50),
    model character varying(100),
    serial_number character varying(100),
    purchase_date date,
    warranty_expiry date,
    status character varying(20) DEFAULT 'Aktif'::character varying NOT NULL,
    assigned_to integer,
    location character varying(100),
    department character varying(50),
    notes text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    remote_id character varying(40)
);

-- Name: assets_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.assets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: assets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.assets_id_seq OWNED BY public.assets.id;

-- Name: assignment_rules; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.assignment_rules (
    category_id integer NOT NULL,
    agent_id integer
);

-- Name: attachments; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.attachments (
    id integer NOT NULL,
    ticket_id integer,
    comment_id integer,
    filename character varying(255) NOT NULL,
    original_name character varying(255) NOT NULL,
    mime_type character varying(100),
    file_size integer,
    storage_path character varying(500),
    uploaded_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    data bytea
);

-- Name: attachments_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.attachments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: attachments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.attachments_id_seq OWNED BY public.attachments.id;

-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.audit_logs (
    id integer NOT NULL,
    ticket_id integer,
    user_id integer,
    action character varying(50) NOT NULL,
    entity_type character varying(30) NOT NULL,
    entity_id integer,
    old_value text,
    new_value text,
    ip_address character varying(45),
    user_agent character varying(255),
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.audit_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;

-- Name: backups; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.backups (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    size_bytes integer,
    data bytea NOT NULL,
    note character varying(100)
);

-- Name: backups_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.backups_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: backups_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.backups_id_seq OWNED BY public.backups.id;

-- Name: canned_responses; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.canned_responses (
    id integer NOT NULL,
    title character varying(100) NOT NULL,
    category character varying(50),
    body text NOT NULL,
    shortcut character varying(20),
    usage_count integer DEFAULT 0,
    created_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: canned_responses_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.canned_responses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: canned_responses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.canned_responses_id_seq OWNED BY public.canned_responses.id;

-- Name: categories; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.categories (
    id integer NOT NULL,
    name character varying(50) NOT NULL,
    parent_id integer,
    description text,
    icon character varying(30),
    sort_order integer DEFAULT 0,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    requires_approval boolean DEFAULT false NOT NULL
);

-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;

-- Name: category_fields; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.category_fields (
    id integer NOT NULL,
    category_id integer NOT NULL,
    field_name character varying(50) NOT NULL,
    field_label character varying(100) NOT NULL,
    field_type character varying(20) NOT NULL,
    field_options text,
    is_required boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0
);

-- Name: category_fields_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.category_fields_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: category_fields_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.category_fields_id_seq OWNED BY public.category_fields.id;

-- Name: comments; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.comments (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    user_id integer,
    author character varying(80) NOT NULL,
    body text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    is_internal boolean DEFAULT false NOT NULL,
    attachments jsonb,
    updated_at timestamp without time zone,
    is_edited boolean DEFAULT false NOT NULL
);

-- Name: comments_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.comments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: comments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.comments_id_seq OWNED BY public.comments.id;

-- Name: departments; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.departments (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    code character varying(20),
    manager_id integer,
    sla_policy_id integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: departments_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.departments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: departments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.departments_id_seq OWNED BY public.departments.id;

-- Name: email_tickets; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.email_tickets (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    message_id character varying(255) NOT NULL,
    thread_id character varying(255),
    from_email character varying(120) NOT NULL,
    to_email character varying(120),
    subject character varying(200),
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: email_tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.email_tickets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: email_tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.email_tickets_id_seq OWNED BY public.email_tickets.id;

-- Name: incidents; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.incidents (
    id integer NOT NULL,
    title character varying(150) NOT NULL,
    description text,
    location character varying(100),
    category_id integer,
    keywords text[] DEFAULT '{}'::text[] NOT NULL,
    master_ticket_id integer,
    status character varying(10) DEFAULT 'active'::character varying NOT NULL,
    created_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    resolved_at timestamp without time zone,
    resolution text
);

-- Name: incidents_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.incidents_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: incidents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.incidents_id_seq OWNED BY public.incidents.id;

-- Name: integrations; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.integrations (
    id integer NOT NULL,
    name character varying(50) NOT NULL,
    type character varying(30) NOT NULL,
    config jsonb NOT NULL,
    events text[],
    is_active boolean DEFAULT true NOT NULL,
    last_triggered_at timestamp without time zone,
    error_count integer DEFAULT 0,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: integrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.integrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: integrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.integrations_id_seq OWNED BY public.integrations.id;

-- Name: kb_articles; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.kb_articles (
    id integer NOT NULL,
    title character varying(200) NOT NULL,
    slug character varying(220) NOT NULL,
    category_id integer,
    content text NOT NULL,
    excerpt character varying(300),
    tags text[],
    view_count integer DEFAULT 0,
    helpful_count integer DEFAULT 0,
    not_helpful_count integer DEFAULT 0,
    is_published boolean DEFAULT false NOT NULL,
    author_id integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: kb_articles_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.kb_articles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: kb_articles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.kb_articles_id_seq OWNED BY public.kb_articles.id;

-- Name: kb_ticket_relations; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.kb_ticket_relations (
    id integer NOT NULL,
    kb_article_id integer NOT NULL,
    ticket_id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: kb_ticket_relations_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.kb_ticket_relations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: kb_ticket_relations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.kb_ticket_relations_id_seq OWNED BY public.kb_ticket_relations.id;

-- Name: license_assignments; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.license_assignments (
    id integer NOT NULL,
    license_id integer NOT NULL,
    user_id integer NOT NULL,
    assigned_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: license_assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.license_assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: license_assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.license_assignments_id_seq OWNED BY public.license_assignments.id;

-- Name: licenses; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.licenses (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    vendor character varying(80),
    license_key character varying(200),
    seats integer,
    expires_at date,
    notes text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: licenses_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.licenses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: licenses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.licenses_id_seq OWNED BY public.licenses.id;

-- Name: locations; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.locations (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    code character varying(20),
    type character varying(30),
    address text,
    city character varying(50),
    phone character varying(20),
    manager_id integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: locations_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.locations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: locations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.locations_id_seq OWNED BY public.locations.id;

-- Name: notifications; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.notifications (
    id integer NOT NULL,
    user_id integer NOT NULL,
    ticket_id integer,
    text character varying(500) NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    type character varying(30) DEFAULT 'info'::character varying NOT NULL,
    title character varying(200)
);

-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;

-- Name: oncall_schedule; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.oncall_schedule (
    id integer NOT NULL,
    week_start date NOT NULL,
    user_id integer
);

-- Name: oncall_schedule_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.oncall_schedule_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: oncall_schedule_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.oncall_schedule_id_seq OWNED BY public.oncall_schedule.id;

-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.push_subscriptions (
    id integer NOT NULL,
    user_id integer NOT NULL,
    endpoint text NOT NULL,
    p256dh character varying(200) NOT NULL,
    auth character varying(100) NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: push_subscriptions_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.push_subscriptions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: push_subscriptions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.push_subscriptions_id_seq OWNED BY public.push_subscriptions.id;

-- Name: recurring_tasks; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.recurring_tasks (
    id integer NOT NULL,
    title character varying(120) NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    category_id integer,
    subcategory_id integer,
    priority character varying(10) DEFAULT 'Düşük'::character varying NOT NULL,
    agent_id integer,
    location character varying(100),
    asset_id integer,
    frequency character varying(12) DEFAULT 'monthly'::character varying NOT NULL,
    next_run date DEFAULT CURRENT_DATE NOT NULL,
    tasks text[] DEFAULT '{}'::text[] NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    last_ticket_id integer,
    last_run_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: recurring_tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.recurring_tasks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: recurring_tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.recurring_tasks_id_seq OWNED BY public.recurring_tasks.id;

-- Name: remote_sessions; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.remote_sessions (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    user_id integer,
    remote_id character varying(40),
    started_at timestamp without time zone DEFAULT now() NOT NULL,
    ended_at timestamp without time zone,
    minutes integer
);

-- Name: remote_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.remote_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: remote_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.remote_sessions_id_seq OWNED BY public.remote_sessions.id;

-- Name: request_templates; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.request_templates (
    id integer NOT NULL,
    name character varying(80) NOT NULL,
    icon character varying(8),
    description_hint character varying(200),
    category_id integer,
    subcategory_id integer,
    priority character varying(10) DEFAULT 'Orta'::character varying NOT NULL,
    title character varying(120) NOT NULL,
    body text DEFAULT ''::text NOT NULL,
    tasks text[] DEFAULT '{}'::text[] NOT NULL,
    requires_approval boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);

-- Name: request_templates_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.request_templates_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: request_templates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.request_templates_id_seq OWNED BY public.request_templates.id;

-- Name: satisfaction_surveys; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.satisfaction_surveys (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    rating integer,
    feedback text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    reason character varying(40),
    CONSTRAINT satisfaction_surveys_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);

-- Name: satisfaction_surveys_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.satisfaction_surveys_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: satisfaction_surveys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.satisfaction_surveys_id_seq OWNED BY public.satisfaction_surveys.id;

-- Name: saved_reports; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.saved_reports (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    type character varying(30) NOT NULL,
    filters jsonb,
    schedule character varying(20),
    recipients text[],
    created_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: saved_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.saved_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: saved_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.saved_reports_id_seq OWNED BY public.saved_reports.id;

-- Name: saved_searches; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.saved_searches (
    id integer NOT NULL,
    user_id integer NOT NULL,
    name character varying(80) NOT NULL,
    params text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: saved_searches_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.saved_searches_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: saved_searches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.saved_searches_id_seq OWNED BY public.saved_searches.id;

-- Name: sla_breaches; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.sla_breaches (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    sla_policy_id integer,
    breach_type character varying(30) NOT NULL,
    expected_at timestamp without time zone NOT NULL,
    actual_at timestamp without time zone,
    breach_minutes integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: sla_breaches_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.sla_breaches_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: sla_breaches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.sla_breaches_id_seq OWNED BY public.sla_breaches.id;

-- Name: sla_policies; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.sla_policies (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    priority character varying(10),
    category_id integer,
    department character varying(50),
    first_response_minutes integer,
    resolution_minutes integer,
    work_hours_only boolean DEFAULT true NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: sla_policies_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.sla_policies_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: sla_policies_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.sla_policies_id_seq OWNED BY public.sla_policies.id;

-- Name: ticket_tasks; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.ticket_tasks (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    text character varying(200) NOT NULL,
    is_done boolean DEFAULT false NOT NULL,
    done_by integer,
    done_at timestamp without time zone,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: ticket_tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.ticket_tasks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: ticket_tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.ticket_tasks_id_seq OWNED BY public.ticket_tasks.id;

-- Name: tickets; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.tickets (
    id integer NOT NULL,
    title character varying(120) NOT NULL,
    category character varying(30) NOT NULL,
    priority character varying(10) DEFAULT 'Orta'::character varying NOT NULL,
    status character varying(20) DEFAULT 'Açık'::character varying NOT NULL,
    description text NOT NULL,
    requester character varying(80) NOT NULL,
    assignee_id integer,
    created_by integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    resolved_at timestamp without time zone,
    category_id integer,
    subcategory_id integer,
    requester_email character varying(120),
    requester_phone character varying(20),
    department character varying(50),
    location character varying(100),
    closed_at timestamp without time zone,
    due_date timestamp without time zone,
    sla_breach_at timestamp without time zone,
    first_response_at timestamp without time zone,
    custom_fields jsonb,
    tags text[],
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp without time zone,
    deleted_by integer,
    team character varying(50) DEFAULT 'IT Destek'::character varying NOT NULL,
    first_response_due timestamp without time zone,
    parent_ticket_id integer,
    source character varying(20) DEFAULT 'web'::character varying NOT NULL,
    approval_status character varying(10),
    approver_id integer,
    approved_at timestamp without time zone,
    template_id integer,
    remote_id character varying(40),
    incident_id integer
);

-- Name: tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.tickets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.tickets_id_seq OWNED BY public.tickets.id;

-- Name: time_entries; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.time_entries (
    id integer NOT NULL,
    ticket_id integer NOT NULL,
    user_id integer NOT NULL,
    minutes integer NOT NULL,
    description text,
    billable boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: time_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.time_entries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: time_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.time_entries_id_seq OWNED BY public.time_entries.id;

-- Name: users; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.users (
    id integer NOT NULL,
    username character varying(40) NOT NULL,
    full_name character varying(80) NOT NULL,
    role character varying(20) DEFAULT 'user'::character varying NOT NULL,
    password_hash character varying(200) NOT NULL,
    email character varying(120),
    department character varying(50),
    location character varying(100),
    is_active boolean DEFAULT true NOT NULL,
    last_login timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    title character varying(80),
    phone character varying(30),
    totp_secret character varying(64),
    totp_enabled boolean DEFAULT false NOT NULL,
    ms_oid character varying(64),
    remote_id character varying(40),
    lang character varying(2) DEFAULT 'tr'::character varying NOT NULL
);

-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;

-- Name: workflow_rules; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.workflow_rules (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    trigger_event character varying(50) NOT NULL,
    conditions jsonb,
    actions jsonb,
    priority integer DEFAULT 0,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

-- Name: workflow_rules_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.workflow_rules_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: workflow_rules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.workflow_rules_id_seq OWNED BY public.workflow_rules.id;

-- Name: agents id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.agents ALTER COLUMN id SET DEFAULT nextval('public.agents_id_seq'::regclass);

-- Name: announcements id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.announcements ALTER COLUMN id SET DEFAULT nextval('public.announcements_id_seq'::regclass);

-- Name: asset_history id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history ALTER COLUMN id SET DEFAULT nextval('public.asset_history_id_seq'::regclass);

-- Name: asset_tickets id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_tickets ALTER COLUMN id SET DEFAULT nextval('public.asset_tickets_id_seq'::regclass);

-- Name: assets id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.assets ALTER COLUMN id SET DEFAULT nextval('public.assets_id_seq'::regclass);

-- Name: attachments id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.attachments ALTER COLUMN id SET DEFAULT nextval('public.attachments_id_seq'::regclass);

-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);

-- Name: backups id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.backups ALTER COLUMN id SET DEFAULT nextval('public.backups_id_seq'::regclass);

-- Name: canned_responses id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.canned_responses ALTER COLUMN id SET DEFAULT nextval('public.canned_responses_id_seq'::regclass);

-- Name: categories id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);

-- Name: category_fields id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.category_fields ALTER COLUMN id SET DEFAULT nextval('public.category_fields_id_seq'::regclass);

-- Name: comments id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.comments ALTER COLUMN id SET DEFAULT nextval('public.comments_id_seq'::regclass);

-- Name: departments id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments ALTER COLUMN id SET DEFAULT nextval('public.departments_id_seq'::regclass);

-- Name: email_tickets id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.email_tickets ALTER COLUMN id SET DEFAULT nextval('public.email_tickets_id_seq'::regclass);

-- Name: incidents id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.incidents ALTER COLUMN id SET DEFAULT nextval('public.incidents_id_seq'::regclass);

-- Name: integrations id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.integrations ALTER COLUMN id SET DEFAULT nextval('public.integrations_id_seq'::regclass);

-- Name: kb_articles id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_articles ALTER COLUMN id SET DEFAULT nextval('public.kb_articles_id_seq'::regclass);

-- Name: kb_ticket_relations id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_ticket_relations ALTER COLUMN id SET DEFAULT nextval('public.kb_ticket_relations_id_seq'::regclass);

-- Name: license_assignments id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.license_assignments ALTER COLUMN id SET DEFAULT nextval('public.license_assignments_id_seq'::regclass);

-- Name: licenses id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.licenses ALTER COLUMN id SET DEFAULT nextval('public.licenses_id_seq'::regclass);

-- Name: locations id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.locations ALTER COLUMN id SET DEFAULT nextval('public.locations_id_seq'::regclass);

-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);

-- Name: oncall_schedule id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.oncall_schedule ALTER COLUMN id SET DEFAULT nextval('public.oncall_schedule_id_seq'::regclass);

-- Name: push_subscriptions id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.push_subscriptions ALTER COLUMN id SET DEFAULT nextval('public.push_subscriptions_id_seq'::regclass);

-- Name: recurring_tasks id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks ALTER COLUMN id SET DEFAULT nextval('public.recurring_tasks_id_seq'::regclass);

-- Name: remote_sessions id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.remote_sessions ALTER COLUMN id SET DEFAULT nextval('public.remote_sessions_id_seq'::regclass);

-- Name: request_templates id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.request_templates ALTER COLUMN id SET DEFAULT nextval('public.request_templates_id_seq'::regclass);

-- Name: satisfaction_surveys id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.satisfaction_surveys ALTER COLUMN id SET DEFAULT nextval('public.satisfaction_surveys_id_seq'::regclass);

-- Name: saved_reports id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_reports ALTER COLUMN id SET DEFAULT nextval('public.saved_reports_id_seq'::regclass);

-- Name: saved_searches id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_searches ALTER COLUMN id SET DEFAULT nextval('public.saved_searches_id_seq'::regclass);

-- Name: sla_breaches id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_breaches ALTER COLUMN id SET DEFAULT nextval('public.sla_breaches_id_seq'::regclass);

-- Name: sla_policies id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_policies ALTER COLUMN id SET DEFAULT nextval('public.sla_policies_id_seq'::regclass);

-- Name: ticket_tasks id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.ticket_tasks ALTER COLUMN id SET DEFAULT nextval('public.ticket_tasks_id_seq'::regclass);

-- Name: tickets id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets ALTER COLUMN id SET DEFAULT nextval('public.tickets_id_seq'::regclass);

-- Name: time_entries id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.time_entries ALTER COLUMN id SET DEFAULT nextval('public.time_entries_id_seq'::regclass);

-- Name: users id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);

-- Name: workflow_rules id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.workflow_rules ALTER COLUMN id SET DEFAULT nextval('public.workflow_rules_id_seq'::regclass);

-- Name: agents agents_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT agents_name_key UNIQUE (name);

-- Name: agents agents_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT agents_pkey PRIMARY KEY (id);

-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);

-- Name: app_migrations app_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.app_migrations
    ADD CONSTRAINT app_migrations_pkey PRIMARY KEY (name);

-- Name: app_state app_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.app_state
    ADD CONSTRAINT app_state_pkey PRIMARY KEY (key);

-- Name: asset_history asset_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history
    ADD CONSTRAINT asset_history_pkey PRIMARY KEY (id);

-- Name: asset_tickets asset_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_tickets
    ADD CONSTRAINT asset_tickets_pkey PRIMARY KEY (id);

-- Name: assets assets_asset_tag_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_asset_tag_key UNIQUE (asset_tag);

-- Name: assets assets_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_pkey PRIMARY KEY (id);

-- Name: assets assets_serial_number_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_serial_number_key UNIQUE (serial_number);

-- Name: assignment_rules assignment_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assignment_rules
    ADD CONSTRAINT assignment_rules_pkey PRIMARY KEY (category_id);

-- Name: attachments attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);

-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

-- Name: backups backups_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.backups
    ADD CONSTRAINT backups_pkey PRIMARY KEY (id);

-- Name: canned_responses canned_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.canned_responses
    ADD CONSTRAINT canned_responses_pkey PRIMARY KEY (id);

-- Name: categories categories_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_name_key UNIQUE (name);

-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

-- Name: category_fields category_fields_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.category_fields
    ADD CONSTRAINT category_fields_pkey PRIMARY KEY (id);

-- Name: comments comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_pkey PRIMARY KEY (id);

-- Name: departments departments_code_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_code_key UNIQUE (code);

-- Name: departments departments_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_name_key UNIQUE (name);

-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (id);

-- Name: email_tickets email_tickets_message_id_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.email_tickets
    ADD CONSTRAINT email_tickets_message_id_key UNIQUE (message_id);

-- Name: email_tickets email_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.email_tickets
    ADD CONSTRAINT email_tickets_pkey PRIMARY KEY (id);

-- Name: email_tickets email_tickets_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.email_tickets
    ADD CONSTRAINT email_tickets_ticket_id_key UNIQUE (ticket_id);

-- Name: incidents incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (id);

-- Name: integrations integrations_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.integrations
    ADD CONSTRAINT integrations_name_key UNIQUE (name);

-- Name: integrations integrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.integrations
    ADD CONSTRAINT integrations_pkey PRIMARY KEY (id);

-- Name: kb_articles kb_articles_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_articles
    ADD CONSTRAINT kb_articles_pkey PRIMARY KEY (id);

-- Name: kb_articles kb_articles_slug_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_articles
    ADD CONSTRAINT kb_articles_slug_key UNIQUE (slug);

-- Name: kb_ticket_relations kb_ticket_relations_kb_article_id_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_ticket_relations
    ADD CONSTRAINT kb_ticket_relations_kb_article_id_ticket_id_key UNIQUE (kb_article_id, ticket_id);

-- Name: kb_ticket_relations kb_ticket_relations_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_ticket_relations
    ADD CONSTRAINT kb_ticket_relations_pkey PRIMARY KEY (id);

-- Name: license_assignments license_assignments_license_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.license_assignments
    ADD CONSTRAINT license_assignments_license_id_user_id_key UNIQUE (license_id, user_id);

-- Name: license_assignments license_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.license_assignments
    ADD CONSTRAINT license_assignments_pkey PRIMARY KEY (id);

-- Name: licenses licenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.licenses
    ADD CONSTRAINT licenses_pkey PRIMARY KEY (id);

-- Name: locations locations_code_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_code_key UNIQUE (code);

-- Name: locations locations_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_name_key UNIQUE (name);

-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);

-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

-- Name: oncall_schedule oncall_schedule_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.oncall_schedule
    ADD CONSTRAINT oncall_schedule_pkey PRIMARY KEY (id);

-- Name: oncall_schedule oncall_schedule_week_start_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.oncall_schedule
    ADD CONSTRAINT oncall_schedule_week_start_key UNIQUE (week_start);

-- Name: push_subscriptions push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);

-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

-- Name: recurring_tasks recurring_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks
    ADD CONSTRAINT recurring_tasks_pkey PRIMARY KEY (id);

-- Name: remote_sessions remote_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.remote_sessions
    ADD CONSTRAINT remote_sessions_pkey PRIMARY KEY (id);

-- Name: request_templates request_templates_name_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.request_templates
    ADD CONSTRAINT request_templates_name_key UNIQUE (name);

-- Name: request_templates request_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.request_templates
    ADD CONSTRAINT request_templates_pkey PRIMARY KEY (id);

-- Name: satisfaction_surveys satisfaction_surveys_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.satisfaction_surveys
    ADD CONSTRAINT satisfaction_surveys_pkey PRIMARY KEY (id);

-- Name: satisfaction_surveys satisfaction_surveys_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.satisfaction_surveys
    ADD CONSTRAINT satisfaction_surveys_ticket_id_key UNIQUE (ticket_id);

-- Name: saved_reports saved_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_reports
    ADD CONSTRAINT saved_reports_pkey PRIMARY KEY (id);

-- Name: saved_searches saved_searches_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_searches
    ADD CONSTRAINT saved_searches_pkey PRIMARY KEY (id);

-- Name: sla_breaches sla_breaches_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_breaches
    ADD CONSTRAINT sla_breaches_pkey PRIMARY KEY (id);

-- Name: sla_policies sla_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_policies
    ADD CONSTRAINT sla_policies_pkey PRIMARY KEY (id);

-- Name: ticket_tasks ticket_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.ticket_tasks
    ADD CONSTRAINT ticket_tasks_pkey PRIMARY KEY (id);

-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);

-- Name: time_entries time_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_pkey PRIMARY KEY (id);

-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);

-- Name: workflow_rules workflow_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.workflow_rules
    ADD CONSTRAINT workflow_rules_pkey PRIMARY KEY (id);

-- Name: idx_assets_assigned; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_assets_assigned ON public.assets USING btree (assigned_to);

-- Name: idx_assets_status; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_assets_status ON public.assets USING btree (status);

-- Name: idx_attachments_comment; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_attachments_comment ON public.attachments USING btree (comment_id);

-- Name: idx_attachments_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_attachments_ticket ON public.attachments USING btree (ticket_id);

-- Name: idx_audit_logs_created; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_audit_logs_created ON public.audit_logs USING btree (created_at DESC);

-- Name: idx_audit_logs_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_audit_logs_ticket ON public.audit_logs USING btree (ticket_id);

-- Name: idx_comments_internal; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_comments_internal ON public.comments USING btree (is_internal);

-- Name: idx_comments_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_comments_ticket ON public.comments USING btree (ticket_id);

-- Name: idx_kb_articles_published; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_kb_articles_published ON public.kb_articles USING btree (is_published);

-- Name: idx_kb_articles_slug; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_kb_articles_slug ON public.kb_articles USING btree (slug);

-- Name: idx_notifications_read; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_notifications_read ON public.notifications USING btree (is_read);

-- Name: idx_notifications_user; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_notifications_user ON public.notifications USING btree (user_id);

-- Name: idx_sla_breaches_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_sla_breaches_ticket ON public.sla_breaches USING btree (ticket_id, breach_type);

-- Name: idx_ticket_tasks_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_ticket_tasks_ticket ON public.ticket_tasks USING btree (ticket_id);

-- Name: idx_tickets_assignee; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_assignee ON public.tickets USING btree (assignee_id);

-- Name: idx_tickets_category; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_category ON public.tickets USING btree (category_id);

-- Name: idx_tickets_created_at; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_created_at ON public.tickets USING btree (created_at DESC);

-- Name: idx_tickets_created_by; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_created_by ON public.tickets USING btree (created_by);

-- Name: idx_tickets_deleted; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_deleted ON public.tickets USING btree (is_deleted);

-- Name: idx_tickets_parent; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_parent ON public.tickets USING btree (parent_ticket_id);

-- Name: idx_tickets_priority; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_priority ON public.tickets USING btree (priority);

-- Name: idx_tickets_status; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_tickets_status ON public.tickets USING btree (status);

-- Name: idx_time_entries_ticket; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_time_entries_ticket ON public.time_entries USING btree (ticket_id);

-- Name: agents agents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.agents
    ADD CONSTRAINT agents_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: announcements announcements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: asset_history asset_history_asset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history
    ADD CONSTRAINT asset_history_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE CASCADE;

-- Name: asset_history asset_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history
    ADD CONSTRAINT asset_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: asset_history asset_history_from_user_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history
    ADD CONSTRAINT asset_history_from_user_fkey FOREIGN KEY (from_user) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: asset_history asset_history_to_user_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_history
    ADD CONSTRAINT asset_history_to_user_fkey FOREIGN KEY (to_user) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: asset_tickets asset_tickets_asset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_tickets
    ADD CONSTRAINT asset_tickets_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE CASCADE;

-- Name: asset_tickets asset_tickets_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.asset_tickets
    ADD CONSTRAINT asset_tickets_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: assets assets_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assets
    ADD CONSTRAINT assets_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: assignment_rules assignment_rules_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assignment_rules
    ADD CONSTRAINT assignment_rules_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents(id) ON DELETE CASCADE;

-- Name: assignment_rules assignment_rules_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.assignment_rules
    ADD CONSTRAINT assignment_rules_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;

-- Name: attachments attachments_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.comments(id) ON DELETE CASCADE;

-- Name: attachments attachments_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: attachments attachments_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: audit_logs audit_logs_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: audit_logs audit_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: canned_responses canned_responses_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.canned_responses
    ADD CONSTRAINT canned_responses_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: categories categories_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.categories(id) ON DELETE CASCADE;

-- Name: category_fields category_fields_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.category_fields
    ADD CONSTRAINT category_fields_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;

-- Name: comments comments_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: comments comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: departments departments_manager_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: departments departments_sla_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_sla_policy_id_fkey FOREIGN KEY (sla_policy_id) REFERENCES public.sla_policies(id) ON DELETE SET NULL;

-- Name: email_tickets email_tickets_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.email_tickets
    ADD CONSTRAINT email_tickets_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: incidents incidents_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: incidents incidents_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: incidents incidents_master_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_master_ticket_id_fkey FOREIGN KEY (master_ticket_id) REFERENCES public.tickets(id) ON DELETE SET NULL;

-- Name: kb_articles kb_articles_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_articles
    ADD CONSTRAINT kb_articles_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: kb_articles kb_articles_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_articles
    ADD CONSTRAINT kb_articles_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: kb_ticket_relations kb_ticket_relations_kb_article_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_ticket_relations
    ADD CONSTRAINT kb_ticket_relations_kb_article_id_fkey FOREIGN KEY (kb_article_id) REFERENCES public.kb_articles(id) ON DELETE CASCADE;

-- Name: kb_ticket_relations kb_ticket_relations_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.kb_ticket_relations
    ADD CONSTRAINT kb_ticket_relations_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: license_assignments license_assignments_license_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.license_assignments
    ADD CONSTRAINT license_assignments_license_id_fkey FOREIGN KEY (license_id) REFERENCES public.licenses(id) ON DELETE CASCADE;

-- Name: license_assignments license_assignments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.license_assignments
    ADD CONSTRAINT license_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: locations locations_manager_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: notifications notifications_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: oncall_schedule oncall_schedule_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.oncall_schedule
    ADD CONSTRAINT oncall_schedule_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: push_subscriptions push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: recurring_tasks recurring_tasks_agent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks
    ADD CONSTRAINT recurring_tasks_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents(id) ON DELETE SET NULL;

-- Name: recurring_tasks recurring_tasks_asset_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks
    ADD CONSTRAINT recurring_tasks_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES public.assets(id) ON DELETE SET NULL;

-- Name: recurring_tasks recurring_tasks_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks
    ADD CONSTRAINT recurring_tasks_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: recurring_tasks recurring_tasks_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.recurring_tasks
    ADD CONSTRAINT recurring_tasks_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: remote_sessions remote_sessions_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.remote_sessions
    ADD CONSTRAINT remote_sessions_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: remote_sessions remote_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.remote_sessions
    ADD CONSTRAINT remote_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: request_templates request_templates_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.request_templates
    ADD CONSTRAINT request_templates_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: request_templates request_templates_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.request_templates
    ADD CONSTRAINT request_templates_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: satisfaction_surveys satisfaction_surveys_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.satisfaction_surveys
    ADD CONSTRAINT satisfaction_surveys_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: saved_reports saved_reports_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_reports
    ADD CONSTRAINT saved_reports_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: saved_searches saved_searches_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.saved_searches
    ADD CONSTRAINT saved_searches_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: sla_breaches sla_breaches_sla_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_breaches
    ADD CONSTRAINT sla_breaches_sla_policy_id_fkey FOREIGN KEY (sla_policy_id) REFERENCES public.sla_policies(id) ON DELETE SET NULL;

-- Name: sla_breaches sla_breaches_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_breaches
    ADD CONSTRAINT sla_breaches_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: sla_policies sla_policies_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sla_policies
    ADD CONSTRAINT sla_policies_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: ticket_tasks ticket_tasks_done_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.ticket_tasks
    ADD CONSTRAINT ticket_tasks_done_by_fkey FOREIGN KEY (done_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: ticket_tasks ticket_tasks_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.ticket_tasks
    ADD CONSTRAINT ticket_tasks_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: tickets tickets_approver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_approver_id_fkey FOREIGN KEY (approver_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: tickets tickets_assignee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES public.agents(id) ON DELETE SET NULL;

-- Name: tickets tickets_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: tickets tickets_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: tickets tickets_deleted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: tickets tickets_parent_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_parent_ticket_id_fkey FOREIGN KEY (parent_ticket_id) REFERENCES public.tickets(id) ON DELETE SET NULL;

-- Name: tickets tickets_subcategory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_subcategory_id_fkey FOREIGN KEY (subcategory_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- Name: tickets tickets_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.request_templates(id) ON DELETE SET NULL;

-- Name: time_entries time_entries_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;

-- Name: time_entries time_entries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

