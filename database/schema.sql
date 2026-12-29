-- DICT Logsheet Web Application — database schema snapshot
-- Generated from migrations 001–012 (see database/migrations/ for the source of truth).
-- Apply with: psql -d dict_logsheet -f database/schema.sql
-- The migration runner (npm run migrate) is the supported setup path; this file
-- documents the resulting schema for reference and manual setup.

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: age_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.age_groups (
    id integer NOT NULL,
    label text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: age_groups_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.age_groups ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.age_groups_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    actor_id integer,
    action text NOT NULL,
    entity text NOT NULL,
    entity_id text,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT audit_log_action_check CHECK ((action = ANY (ARRAY['create'::text, 'edit'::text, 'void'::text, 'import'::text, 'export'::text])))
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: csm_responses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.csm_responses (
    id bigint NOT NULL,
    response_date date DEFAULT CURRENT_DATE NOT NULL,
    age_group text NOT NULL,
    sex text NOT NULL,
    gender text NOT NULL,
    region text NOT NULL,
    service_type text NOT NULL,
    office text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    age_other text,
    gender_other text,
    comment text,
    CONSTRAINT csm_responses_age_other_check CHECK ((((age_group = 'Other'::text) AND (age_other IS NOT NULL) AND (btrim(age_other) <> ''::text) AND (length(age_other) <= 30)) OR ((age_group <> 'Other'::text) AND (age_other IS NULL)))),
    CONSTRAINT csm_responses_comment_check CHECK (((comment IS NULL) OR (length(comment) <= 1000))),
    CONSTRAINT csm_responses_gender_check CHECK ((gender = ANY (ARRAY['Masculine'::text, 'Feminine'::text, 'Non-Binary'::text, 'Prefer Not to Say'::text, 'Other'::text]))),
    CONSTRAINT csm_responses_gender_other_check CHECK ((((gender = 'Other'::text) AND (gender_other IS NOT NULL) AND (btrim(gender_other) <> ''::text) AND (length(gender_other) <= 50)) OR ((gender <> 'Other'::text) AND (gender_other IS NULL)))),
    CONSTRAINT csm_responses_service_type_check CHECK ((service_type = ANY (ARRAY['External/Serbisyong Panlabas'::text, 'Internal/Serbisyong Panloob'::text]))),
    CONSTRAINT csm_responses_sex_check CHECK ((sex = ANY (ARRAY['Male'::text, 'Female'::text, 'Prefer not to say'::text])))
);


--
-- Name: csm_responses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.csm_responses ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.csm_responses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: import_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_batches (
    id bigint NOT NULL,
    filename text NOT NULL,
    uploaded_by integer NOT NULL,
    row_count integer DEFAULT 0 NOT NULL,
    success_count integer DEFAULT 0 NOT NULL,
    error_count integer DEFAULT 0 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    duplicate_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT import_batches_duplicate_count_check CHECK ((duplicate_count >= 0)),
    CONSTRAINT import_batches_error_count_check CHECK ((error_count >= 0)),
    CONSTRAINT import_batches_row_count_check CHECK ((row_count >= 0)),
    CONSTRAINT import_batches_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text]))),
    CONSTRAINT import_batches_success_count_check CHECK ((success_count >= 0))
);


--
-- Name: import_batches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.import_batches ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.import_batches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: offices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.offices (
    id integer NOT NULL,
    name text NOT NULL,
    service_type text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT offices_service_type_check CHECK ((service_type = ANY (ARRAY['External/Serbisyong Panlabas'::text, 'Internal/Serbisyong Panloob'::text])))
);


--
-- Name: offices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.offices ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.offices_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: purposes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purposes (
    id integer NOT NULL,
    name text NOT NULL,
    is_other boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: purposes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.purposes ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.purposes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: regions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regions (
    id integer NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: regions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.regions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.regions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version text NOT NULL,
    checksum text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    username text NOT NULL,
    full_name text NOT NULL,
    role text NOT NULL,
    password_hash text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['front_desk'::text, 'administrator'::text]))),
    CONSTRAINT users_username_check CHECK ((username = lower(username)))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.users ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: visitor_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.visitor_logs (
    id bigint NOT NULL,
    visit_date date DEFAULT CURRENT_DATE NOT NULL,
    name text NOT NULL,
    gender text NOT NULL,
    purpose text NOT NULL,
    purpose_other text,
    contact_number text NOT NULL,
    created_by integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    voided boolean DEFAULT false NOT NULL,
    source text DEFAULT 'staff'::text NOT NULL,
    time_in timestamp with time zone,
    time_out timestamp with time zone,
    time_out_by text,
    survey_completed boolean DEFAULT false NOT NULL,
    close_reason character varying(200),
    CONSTRAINT visitor_logs_contact_number_check CHECK ((contact_number ~ '^(09[0-9]{9}|\+639[0-9]{9})$'::text)),
    CONSTRAINT visitor_logs_gender_check CHECK ((gender = ANY (ARRAY['Male'::text, 'Female'::text, 'Others'::text]))),
    CONSTRAINT visitor_logs_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 120))),
    CONSTRAINT visitor_logs_purpose_other_check CHECK (((purpose_other IS NULL) OR ((length(btrim(purpose_other)) >= 1) AND (length(btrim(purpose_other)) <= 120)))),
    CONSTRAINT visitor_logs_purpose_other_required CHECK ((((purpose = 'Others'::text) AND (purpose_other IS NOT NULL)) OR ((purpose <> 'Others'::text) AND (purpose_other IS NULL)))),
    CONSTRAINT visitor_logs_source_check CHECK ((source = ANY (ARRAY['public'::text, 'staff'::text, 'import'::text]))),
    CONSTRAINT visitor_logs_time_order CHECK ((time_out >= time_in)),
    CONSTRAINT visitor_logs_time_out_by_check CHECK ((time_out_by = ANY (ARRAY['visitor'::text, 'staff'::text])))
);


--
-- Name: visitor_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.visitor_logs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.visitor_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: age_groups age_groups_label_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.age_groups
    ADD CONSTRAINT age_groups_label_key UNIQUE (label);


--
-- Name: age_groups age_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.age_groups
    ADD CONSTRAINT age_groups_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: csm_responses csm_responses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.csm_responses
    ADD CONSTRAINT csm_responses_pkey PRIMARY KEY (id);


--
-- Name: import_batches import_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT import_batches_pkey PRIMARY KEY (id);


--
-- Name: offices offices_name_service_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.offices
    ADD CONSTRAINT offices_name_service_type_key UNIQUE (name, service_type);


--
-- Name: offices offices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.offices
    ADD CONSTRAINT offices_pkey PRIMARY KEY (id);


--
-- Name: purposes purposes_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purposes
    ADD CONSTRAINT purposes_name_key UNIQUE (name);


--
-- Name: purposes purposes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purposes
    ADD CONSTRAINT purposes_pkey PRIMARY KEY (id);


--
-- Name: regions regions_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regions
    ADD CONSTRAINT regions_name_key UNIQUE (name);


--
-- Name: regions regions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regions
    ADD CONSTRAINT regions_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: visitor_logs visitor_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visitor_logs
    ADD CONSTRAINT visitor_logs_pkey PRIMARY KEY (id);


--
-- Name: audit_log_actor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_actor_idx ON public.audit_log USING btree (actor_id);


--
-- Name: audit_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_log_created_at_idx ON public.audit_log USING btree (created_at DESC);


--
-- Name: csm_responses_office_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX csm_responses_office_idx ON public.csm_responses USING btree (office);


--
-- Name: csm_responses_response_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX csm_responses_response_date_idx ON public.csm_responses USING btree (response_date);


--
-- Name: import_batches_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX import_batches_created_at_idx ON public.import_batches USING btree (created_at DESC);


--
-- Name: visitor_logs_name_lower_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX visitor_logs_name_lower_idx ON public.visitor_logs USING btree (lower(name));


--
-- Name: visitor_logs_purpose_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX visitor_logs_purpose_idx ON public.visitor_logs USING btree (purpose);


--
-- Name: visitor_logs_visit_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX visitor_logs_visit_date_idx ON public.visitor_logs USING btree (visit_date);


--
-- Name: visitor_logs_voided_visit_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX visitor_logs_voided_visit_date_idx ON public.visitor_logs USING btree (voided, visit_date);


--
-- Name: audit_log audit_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: csm_responses csm_responses_age_group_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.csm_responses
    ADD CONSTRAINT csm_responses_age_group_fkey FOREIGN KEY (age_group) REFERENCES public.age_groups(label) ON UPDATE CASCADE;


--
-- Name: csm_responses csm_responses_office_check; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.csm_responses
    ADD CONSTRAINT csm_responses_office_check FOREIGN KEY (office, service_type) REFERENCES public.offices(name, service_type) ON UPDATE CASCADE;


--
-- Name: csm_responses csm_responses_region_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.csm_responses
    ADD CONSTRAINT csm_responses_region_fkey FOREIGN KEY (region) REFERENCES public.regions(name) ON UPDATE CASCADE;


--
-- Name: import_batches import_batches_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_batches
    ADD CONSTRAINT import_batches_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: visitor_logs visitor_logs_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visitor_logs
    ADD CONSTRAINT visitor_logs_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: visitor_logs visitor_logs_purpose_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visitor_logs
    ADD CONSTRAINT visitor_logs_purpose_fkey FOREIGN KEY (purpose) REFERENCES public.purposes(name) ON UPDATE CASCADE;


--
-- PostgreSQL database dump complete
--


