# SWK OS — Lifetime Production Deployment on AWS (EC2 or Lightsail + PostgreSQL + S3)

SWK OS runs on **PostgreSQL 16** (with a synchronous worker bridge — low DB latency matters!) and stores files either on persistent SSD or directly in **AWS S3**.

## Which AWS option should you pick?

| Architecture | Best For | Region for Dubai | Approx. Cost / Month | Database & Durability |
| :--- | :--- | :--- | :--- | :--- |
| **Option 1: AWS EC2 (`t4g.small` or `t3.small`) + AWS RDS PostgreSQL (`db.t4g.micro` / `small`) + AWS S3** *(Recommended for UAE & Lifetime Scale)* | Fastest speed in Dubai (<10 ms), fully managed automated DB backups, point-in-time recovery, zero disk risk | **`me-central-1` (UAE — Dubai)** | ~\$28–\$45/mo (lower with 1-yr/3-yr Savings Plan) | Managed PostgreSQL 16 (automatic daily snapshots, point-in-time restore, encrypted EBS) + S3 (99.999999999% durability) |
| **Option 2: AWS Lightsail (2 GB or 4 GB Ubuntu) + Lightsail Managed PostgreSQL + S3** | Simple fixed monthly bill, easy AWS Console UI | `ap-south-1` (Mumbai) or `eu-central-1` (Frankfurt) *(Lightsail is not in `me-central-1`)* | \$27/mo (\$12 instance + \$15 Managed Postgres) or \$39/mo (4 GB instance) | Managed PostgreSQL 16 (7-day automatic snapshots + manual snapshots) + S3 nightly backups |
| **Option 3: Single AWS EC2 (`t4g.medium` in Dubai) or Lightsail (4 GB) + Docker PostgreSQL 16 + S3 Nightly Backups** | Lowest monthly cost with full Postgres 16 + off-site lifetime S3 backups | **`me-central-1` (Dubai on EC2)** or Mumbai/Frankfurt on Lightsail | ~\$15–\$24/mo + ~\$1/mo S3 | Dedicated PostgreSQL 16 on persistent EBS/SSD + automated nightly `pg_dump` & uploads pushed to S3 |

> **Why keep App + Database in the same AWS region & AZ?**
> SWK OS executes queries synchronously over PostgreSQL (`src/server/pgbridge.ts`). Putting the app server and PostgreSQL in the **same AWS region & Availability Zone** keeps DB round-trips under `0.5 ms`, making the web app, mobile apps, and SWK Inside instantaneous.

---

## Step-by-Step Deployment (15 Minutes)

### 1. Provision Server on AWS
- **EC2 (Recommended for Dubai):**
  1. Launch **Ubuntu 24.04 LTS** (`t4g.small` ARM64 or `t3.small` x86_64 — 2 vCPU, 2 GB RAM, **30 GB gp3 EBS** volume) in **`me-central-1` (UAE)**.
  2. Attach an **Elastic IP** so your IP never changes.
  3. Security Group inbound rules: allow **TCP 22** (your IP), **TCP 80**, **TCP 443**, and **UDP 443**.
  4. Optional (best practice): attach an IAM Role granting `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, `s3:ListBucket` on your SWK S3 buckets (zero static AWS keys needed!).
- **Lightsail:**
  1. Create an **Ubuntu 24.04** instance (2 GB RAM / \$12 or 4 GB RAM / \$24) in **Mumbai** or **Frankfurt**.
  2. Attach a **Static IP** and open ports **22, 80, 443** in Networking.

### 2. Provision Managed PostgreSQL (Recommended for Lifetime)
- **AWS RDS (in `me-central-1` Dubai):**
  - Engine: **PostgreSQL 16**, Template: **Production** or **Free Tier / Dev** (`db.t4g.micro` or `db.t4g.small`), Storage autoscaling enabled (20 GB → 200 GB), Automated backups **14–35 days**, Deletion protection **ON**.
  - Put RDS in the **same VPC** as your EC2 instance and allow inbound **TCP 5432** ONLY from the EC2 Security Group.
- **Lightsail Managed Database:**
  - Create **PostgreSQL 16** in the **same region** as your Lightsail instance (`Standard \$15/mo`).
  - Keep Public Mode OFF if connecting via Lightsail private endpoint.

### 3. Point DNS to Your Static / Elastic IP
In your DNS provider (Cloudflare / Route 53 / GoDaddy):
- Create an `A` record for `os.swk.properties` → `<YOUR_ELASTIC_OR_STATIC_IP>` (DNS only / grey cloud if using Caddy Let's Encrypt directly, or Cloudflare Full Strict).

### 4. Clone & Run Setup Script on the Server
```bash
git clone https://github.com/swkpropertiesuae/SWKOS.git /opt/swkos
cd /opt/swkos
chmod +x deploy/aws/setup-ubuntu.sh deploy/aws/backup-and-restore.sh

# First run installs Docker, swap, firewall, AWS RDS CA bundle, and creates deploy/aws/.env:
./deploy/aws/setup-ubuntu.sh --managed-db   # or --local-db if using Docker Postgres
```

Edit `/opt/swkos/deploy/aws/.env` (`nano deploy/aws/.env`):
- Set `DOMAIN=os.swk.properties` and `PUBLIC_URL=https://os.swk.properties`
- Set `DATABASE_URL` (for RDS / Lightsail DB, also uncomment `PG_CA_CERT_FILE=/etc/swk-certs/aws-rds-global-bundle.pem`)
- Set strong `OWNER_PASSWORD`, `ADMIN_PASSWORD`, `MANAGER_PASSWORD`, `BDM_PASSWORD`, `ADVISOR_PASSWORD`
- Set `AWS_S3_BUCKET` (durable lifetime storage for videos, chat files, and documents) and `BACKUP_S3_BUCKET` (nightly off-site PostgreSQL dumps)

Then launch:
```bash
# If using AWS RDS or Lightsail Managed PostgreSQL:
./deploy/aws/setup-ubuntu.sh --managed-db

# OR if using local Docker PostgreSQL 16 on the same server:
./deploy/aws/setup-ubuntu.sh --local-db
```

Caddy automatically obtains and renews Let's Encrypt SSL certificates — visit `https://os.swk.properties`!

---

## Day-2 Operations & Lifetime Maintenance

- **Update to latest GitHub code (zero data loss):**
  ```bash
  cd /opt/swkos && git pull origin main
  cd deploy/aws && sudo docker compose --env-file .env up -d --build
  # (add --profile local-db if running local Docker Postgres)
  ```
- **Check live health & database round-trip time:**
  ```bash
  curl -fsS https://os.swk.properties/api/health
  sudo docker compose -f /opt/swkos/deploy/aws/docker-compose.yml logs -f swkos
  ```
- **Manual instant backup / restore:**
  ```bash
  /opt/swkos/deploy/aws/backup-and-restore.sh backup
  /opt/swkos/deploy/aws/backup-and-restore.sh restore /opt/swkos/deploy/aws/backups/swkos-db-YYYY-MM-DD_HHMM.sql.gz
  ```
- **S3 Lifecycle Rule (Lifetime Cost Control):**
  In AWS S3 on your `BACKUP_S3_BUCKET`, enable Bucket Versioning + a Lifecycle Rule transitioning backups older than 30 days to **S3 Glacier Instant Retrieval** (costs pennies per month for years of immutable daily snapshots!).
