# وصلة
متابعة دوام الفريق عن بُعد، بعلم الموظف وموافقته.

- `site/` الموقع (GitHub Pages)
- `db/schema.sql` قاعدة البيانات والصلاحيات (Supabase)
- `windows/` برنامج الموظف (Go): `GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H windowsgui -s -w" -o Wasla.exe .`

`site/config.json` فيه عنوان القاعدة والمفتاح العام بس (publishable). ممنوع يتحط فيه أي مفتاح سري.
