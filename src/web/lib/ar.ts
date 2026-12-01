// English → Arabic UI dictionary. Anything missing falls back to English.
const RAW = `
Dashboard|لوحة التحكم
Operations|العمليات
Deals|الصفقات
Deal|صفقة
Deal files|ملفات الصفقات
Deals & Pipeline|الصفقات وخط البيع
Master Deal|صفقة
Leads|العملاء المحتملون
Lead|عميل محتمل
Lead Search|بحث العملاء المحتملين
CRM & Sales|العملاء والمبيعات
Properties|العقارات
Property|عقار
Property No.|رقم العقار
Properties & Units|العقارات والوحدات
Communities|المجتمعات السكنية
Developers|المطورون
Mandates|الموكّنة
Mandate|موكّنة
Viewings|المعاينات
Viewing|معاينة
Offers|العروض
Offer|عرض
Sales Contracts|عقود البيع
Sales contract|عقد بيع
Leases|عقود الإيجار
Lease|عقد إيجار
Leases & Property Management|الإيجار وإدارة الأملاك
Rent Schedule|جدول الإيجار
Rent Schedules|جداول الإيجار
Rent Receipts|سندات الإيجار
Renewals|التجديلات
Snagging|مطابقة التسليم
Handover|التسليم
Accounting|المحاسبة
Accounts|الحسابات
Invoices|الفواتير
Invoice|فاتورة
Invoice no.|رقم الفاتورة
Invoice date|تاريخ الفاتورة
Bills|فواتير الموردين
Bill|فاتورة مورد
Receipts|السندات
Payment|دفعة
Payments|الدفعات
Payment no.|رقم السند
Method|الطريقة
Reference|المرجع
Bank Accounts|الحسابات البنكية
Bank Transactions|حركات بنكية
Bank Statement Import|استيراد كشف الحساب
Journal Entries|قيود اليومية
Fixed Assets|الأصول الثابتة
Expenses|المصروفات
Ledger|دفتر الأستاذ
Trial Balance|ميزان المراجعة
Debit|مدين
Credit|دائن
Paid|المدفوع
Balance|الرصيد
Revenue (AED)|الإيرادات (درهم)
Cost (AED)|التكلفة (درهم)
Profit (AED)|الربح (درهم)
Currency|العملة
Exchange rates|أسعار الصرف
Payment terms|شروط الدفع
People|الموظفون
Employees|الموظفون
Employee no.|رقم الموظف
Join date|تاريخ الانضمام
Nationality|الجنسية
Passport no.|رقم جواز السفر
Passport expiry|انتهاء جواز السفر
Emirates ID|الهوية الإماراتية
Visa expiry|انتهاء التأشيرة
Job title|المسمى الوظيفي
Branch|الفرع
Departments|الأقسام
Attendance|الحضور
Leave|الإجازة
Payroll|الرواتب
Payslips|قسائم الرواتب
Basic salary|الراتب الأساسي
Housing|بدل السكن
Allowances|البدلات
Overtime|العمل الإضافي
Deductions|الخصومات
Net pay|صافي الراتب
Agents|الوكلاء
Agent commissions|عمولات الوكلاء
Compliance|الامتثال
Licences|التراخيص
Permits|التصاريح
Projects|المشاريع
Documents|المستندات
Document no.|رقم المستند
Document type|نوع المستند
Automation|الأتمتة
Announcements|الإعلانات
Reports|التقارير
Administration|الإدارة
Users|المستخدمون
Roles|الأدوار
Sessions|الجلسات
Settings|الإعدادات
Audit log|سجل التدقيق
Workspaces|مساحات العمل
Books|الدفاتر
Party|جهة اتصال
Customers|العملاء
Customer|عميل
Vendors|الموردون
Vendor|مورد
VAT Codes|رموز الضريبة
Service items|بنود الخدمة
Charge codes|رموز الرسوم
Countries|الدول
Currencies|العملات
Companies|الشركات
Legal entities|الكيانات القانونية
Branches|الفروع
Tax Invoice|فاتورة ضريبية
Quotations|عروض الأسعار
Quotation|عرض سعر
Quote no.|رقم العرض
Valid until|صالح حتى
Salesperson|مسؤول المبيعات
Campaigns|الحملات
Marketing|التسويق
Opportunities|الفرص
Opportunity|فرصة
Contacts|جهات الاتصال
Notes|ملاحظات
Attachments|المرفقات
File|الملف
Support|الدعم
Tickets|التذاكر
Ticket no.|رقم التذكرة
Claims|المطالبات
Dispute|نزاع
Priority|الأولوية
Resolution|الحل
Due|مستحق
Start date|تاريخ البدء
End date|تاريخ الانتهاء
Status|الحالة
Type|النوع
Name|الاسم
Code|الرمز
Qty|الكمية
Rate|السعر
Amount|المبلغ
Total|الإجمالي
Net profit / (loss)|صافي الربح / (الخسارة)
Fiscal year|السنة المالية
Period|الفترة
Receivables|الذمم المدينة
Payables|الذمم الدائنة
Ageing|تقادم الديون
Cash flow|التدفق النقدي
Owner|المالك
Landlord|المالك
Tenant|المستأجر
Buyer|المشتري
Seller|البائع
Landlord & Tenant|المالك والمستأجر
Security deposit|مبلغ التأمين
Agency fee|أتعاب الوساطة
Commission|العمولة
Annual rent|الإيجار السنوي
Cheques|الشيكات
Ejari|إجاري
Building|المبنى
Unit|الوحدة
Bedrooms|غرف النوم
Bathrooms|دورات المياه
Area (sqft)|المساحة (قدم²)
Furnishing|التجهيزات
Floor|الطابق
Parking|مواقف السيارات
Listing|إدراج عقاري
Portal|منصة إعلانية
Price|السعر
Asking price|السعر المطلوب
Asking rent|الإيجار المطلوب
Valuation|التقييم
ROI|العائد على الاستثمار
Service charge|رسوم الخدمة
Maintenance|الصيانة
Inspections|التفتيش
Escrow|الحساب الوصي
Title deed|صك التملك
DLD|دائرة الأراضي والعقارات
RERA|ريرا
Trakheesi|ترخيصي
Permit no.|رقم التصريح
`
export const AR: Record<string, string> = {}
for (const line of RAW.split('\n')) { const i = line.indexOf('|'); if (i > 0) AR[line.slice(0, i).trim()] = line.slice(i + 1).trim() }

// common interface strings
Object.assign(AR, {
  Save: 'حفظ', 'Save Changes': 'حفظ التغييرات', Cancel: 'إلغاء', Edit: 'تعديل', Create: 'إنشاء', Delete: 'حذف', Back: 'رجوع', Search: 'بحث', Export: 'تصدير', Filters: 'تصفية', Print: 'طباعة', Close: 'إغلاق', Send: 'إرسال', Post: 'ترحيل', Void: 'إلغاء المستند',
  'Log Out': 'تسجيل الخروج', Help: 'مساعدة', Blog: 'المدونة', Notifications: 'الإشعارات', Report: 'تقرير', 'Bulk Mail / Print': 'بريد / طباعة جماعية', KPI: 'مؤشرات الأداء',
  Comments: 'التعليقات', 'Follow Up': 'المتابعة', References: 'المراجع', Tags: 'الوسوم', Links: 'الروابط', Likes: 'الإعجابات', Complaints: 'الشكاوى', 'Video Call': 'مكالمة فيديو', History: 'السجل',
  Overview: 'نظرة عامة', 'Recent Deals': 'أحدث الصفقات', 'Recent Call List': 'أحدث المكالمات', 'Sales (Branch)': 'المبيعات (حسب الفرع)',
  'Welcome to SWK OS': 'مرحباً بكم في نظام إس دبليو كي للعقارات', 'Track and Manage Deals, Properties, Leases, Accounts and Compliance': 'تتبع وإدارة الصفقات والعقارات والإيجارات والحسابات والامتثال',
  'All statuses': 'كل الحالات', 'Page': 'صفحة', 'No records': 'لا توجد سجلات', Loading: 'جارٍ التحميل…', Records: 'سجلات', 'New': 'جديد', Draft: 'مسودة', Posted: 'مرحّل', Paid: 'مدفوع', Open: 'مفتوح', Closed: 'مغلق', Pending: 'قيد الانتظار', Approved: 'معتمد', Rejected: 'مرفوض', Cancelled: 'ملغى',
  'Language': 'اللغة', 'Signed in as': 'تم الدخول باسم', 'Change it now': 'غيّرها الآن', 'You are signed in with the default password.': 'أنت تستخدم كلمة المرور الافتراضية.',
})

// new screens: home board, alarms, warnings, commissions, portal listings, invoice designer, document review, brokerage dashboard, customiser
const RAW2 = `
Loading today's board…|جارٍ تحميل لوحة اليوم…
Could not load the department board.|تعذّر تحميل لوحة الأقسام.
Retry|إعادة المحاولة
Today's board|لوحة اليوم
Daily tasks|المهام اليومية
Completed|المنجزة
Closings|الصفقات المغلقة
Off-Plan|على الخارطة
Secondary|السوق الثانوي
Leasing|التأجير
None|لا يوجد
Move|نقل
Legend:|مفتاح الألوان:
Tasks · assigned from → to|المهام · من ← إلى
Loading tasks…|جارٍ تحميل المهام…
No tasks here.|لا توجد مهام هنا.
Done|تم
Late|متأخرة
All tasks|كل المهام
Assign a task|إسناد مهمة
Show done|إظهار المنجزة
Loading notes…|جارٍ تحميل الملاحظات…
Sticky notes|الملاحظات اللاصقة
When (Dubai time)|الموعد (بتوقيت دبي)
Repeat|التكرار
Once|مرة واحدة
Every day|كل يوم
Working days (Mon–Sat)|أيام العمل (الإثنين – السبت)
Every week|كل أسبوع
For|إلى
Only me|أنا فقط
Everyone (team announcement)|الجميع (إعلان للفريق)
Colour|اللون
Pin to the top|تثبيت في الأعلى
Shown to every staff member|يظهر لجميع الموظفين
They get a notification|يصلهم إشعار
Today across the departments|اليوم في جميع الأقسام
Completed today|المنجزة اليوم
Task filter|تصفية المهام
Assigned by|أسندها
Assigned to|مسندة إلى
Delete note|حذف الملاحظة
Title|العنوان
Write the note…|اكتب الملاحظة…
Note|ملاحظة
Alert|تنبيه
Alarm|منبّه
Alerts and alarms|التنبيهات والمنبّهات
Dismiss|إغلاق
Mark done|تم الإنجاز
Stop for today|إيقاف لليوم
5 min|5 دقائق
15 min|15 دقيقة
1 hour|ساعة
Reminder|تذكير
My account|حسابي
My warnings|إنذاراتي
You have no warnings.|لا توجد لديك إنذارات.
Reason|السبب
What happened|ما حدث
Policy / contract clause|البند في السياسة / العقد
What must change|ما يجب تغييره
If this happens again|إذا تكرر ذلك
Review date|تاريخ المراجعة
I acknowledge receipt|أقرّ بالاستلام
I dispute this warning|أعترض على هذا الإنذار
Waiting for your acknowledgement|بانتظار إقرارك بالاستلام
Warning acknowledged|تم الإقرار بالإنذار
Your response has been sent to the Owner|تم إرسال ردك إلى المالك
Warning register|سجل الإنذارات
Issue a warning|إصدار إنذار
Only the Owner can issue warnings|المالك وحده يمكنه إصدار الإنذارات
Active|نشط
All|الكل
Warning|إنذار
Employee|الموظف
Level|الدرجة
Issued|صادر
Letter|الخطاب
No warnings in this view.|لا توجد إنذارات في هذا العرض.
Per person|لكل موظف
Nobody has a warning.|لا يوجد أي موظف لديه إنذار.
Open record|فتح السجل
Print / save PDF|طباعة / حفظ PDF
To:|إلى:
Subject:|الموضوع:
Issued by:|صادر عن:
Received by employee:|استلمه الموظف:
Employee response|رد الموظف
Warning figures|أرقام الإنذارات
Show|عرض
Warnings per person|الإنذارات لكل موظف
Verbal warning (recorded)|إنذار شفهي (مسجّل)
First written warning|إنذار كتابي أول
Second written warning|إنذار كتابي ثانٍ
Final written warning|إنذار كتابي نهائي
Show-cause notice|إشعار لبيان الأسباب
Suspension notice|إشعار إيقاف عن العمل
Attendance & punctuality|الحضور والالتزام بالمواعيد
Conduct & behaviour|السلوك والتصرف
Performance & targets|الأداء والأهداف
RERA / compliance breach|مخالفة ريرا / الامتثال
Client complaint|شكوى عميل
Company policy breach|مخالفة سياسة الشركة
Confidentiality / data|السرية / البيانات
Personal account / cash handling|حساب شخصي / التعامل النقدي
Other|أخرى
Acknowledged by employee|أقرّ به الموظف
Employee disputes|الموظف معترض
Under review|قيد المراجعة
Closed – improved|مغلق – تحسّن الأداء
Escalated|مُصعَّد
Withdrawn|مسحوب
Warning no.|رقم الإنذار
Employee name|اسم الموظف
Designation|المسمى الوظيفي
Department|القسم
Reason category|فئة السبب
Incident date|تاريخ الواقعة
Issued on|تاريخ الإصدار
Policy / contract clause breached|البند المخالف في السياسة / العقد
Consequence if repeated|العاقبة عند التكرار
Acknowledged at|تاريخ الإقرار
Issued by|صادر عن
Internal notes (management)|ملاحظات داخلية (الإدارة)
Commissions|العمولات
Commission|العمولة
Commission payments|مدفوعات العمولات
Commission payment|دفعة عمولة
Payments table|جدول المدفوعات
New commission|عمولة جديدة
Loading commissions…|جارٍ تحميل العمولات…
No commissions yet.|لا توجد عمولات بعد.
Earned|المستحقة
Owed|المتبقية
Agent|الوكيل
Source|المصدر
Gross|الإجمالي
A2A|وكيل لوكيل
Agent share|حصة الوكيل
To pay|للدفع
Pay|دفع
No commissions in this view.|لا توجد عمولات في هذا العرض.
Record payment|تسجيل دفعة
Payment records|سجلات الدفع
No payments yet.|لا توجد مدفوعات بعد.
Amount (AED)|المبلغ (درهم)
Amount paid (AED)|المبلغ المدفوع (درهم)
Payment date|تاريخ الدفع
Payment no.|رقم الدفعة
Method|طريقة الدفع
Bank / cheque reference|مرجع البنك / الشيك
Paid from (company bank)|مدفوع من (بنك الشركة)
Agent IBAN|آيبان الوكيل
Recorded by|سجّلها
Commission figures|أرقام العمولات
View|عرض
Recorded|مسجّلة
Cleared|محصّلة
Bounced|مرتجعة
Reversed|معكوسة
Bank transfer to agent IBAN|تحويل بنكي إلى آيبان الوكيل
Company cheque|شيك الشركة
WPS salary run|مسير رواتب نظام حماية الأجور
Manager's cheque|شيك مصرفي
Adjustment / set-off|تسوية / مقاصة
Bayut & Property Finder listings|إعلانات بيوت وبروبرتي فايندر
Portal listing|إعلان على البوابة
Portals|البوابات
Portal|البوابة
Import portal file|استيراد ملف البوابة
Add advert|إضافة إعلان
Live|منشور
Search adverts|بحث الإعلانات
By agent|حسب الوكيل
All adverts|كل الإعلانات
Loading adverts…|جارٍ تحميل الإعلانات…
No adverts here yet|لا توجد إعلانات هنا بعد
Add the first advert|أضف أول إعلان
Agent:|الوكيل:
Verified|موثّق
Details|التفاصيل
Listing figures|أرقام الإعلانات
Portal reference|مرجع البوابة
Advert title|عنوان الإعلان
Link to the advert|رابط الإعلان
Main photo (link)|الصورة الرئيسية (رابط)
Purpose|الغرض
Sale|بيع
Rent|إيجار
Completion|حالة الإنجاز
Ready|جاهز
Off-plan|على الخارطة
Community / area|المجتمع / المنطقة
Building / project|المبنى / المشروع
Bedrooms|غرف النوم
Bathrooms|الحمامات
Size (sq ft)|المساحة (قدم مربع)
Price (AED)|السعر (درهم)
Rent per|الإيجار لكل
DLD / Trakheesi permit no.|رقم تصريح دائرة الأراضي / تراخيصي
Agent name (as on portal)|اسم الوكيل (كما في البوابة)
Linked property|العقار المرتبط
Linked unit|الوحدة المرتبطة
Paused|متوقف
Expired|منتهي
Sold / rented|مباع / مؤجر
Verified / TruCheck|موثّق / TruCheck
Featured / Premium|مميز / بريميوم
Quality score (0-100)|درجة الجودة (0-100)
Views|المشاهدات
Leads / enquiries|العملاء / الاستفسارات
Calls|المكالمات
WhatsApp clicks|نقرات واتساب
Published|تاريخ النشر
Expires|ينتهي في
Custom invoices|الفواتير المخصصة
Custom invoice|فاتورة مخصصة
Invoice designer|مصمم الفواتير
Accent|لون التمييز
Add line|إضافة بند
Fill from a company bank account|التعبئة من حساب بنكي للشركة
Choose…|اختر…
Preview|معاينة
Save as copy|حفظ كنسخة
Print / PDF|طباعة / PDF
Post to accounts|ترحيل إلى الحسابات
Before saving:|قبل الحفظ:
Saved invoices|الفواتير المحفوظة
None yet.|لا يوجد بعد.
Tax Invoice|فاتورة ضريبية
Commission Tax Invoice|فاتورة ضريبية للعمولة
Proforma Invoice|فاتورة مبدئية
Simplified Tax Invoice|فاتورة ضريبية مبسطة
Credit Note|إشعار دائن
Quotation|عرض سعر
Invoice no.|رقم الفاتورة
Invoice date|تاريخ الفاتورة
Date of supply|تاريخ التوريد
Client PO|أمر شراء العميل
Bill to|فاتورة إلى
Amount due|المبلغ المستحق
Description|الوصف
Unit price|سعر الوحدة
Taxable|الخاضع للضريبة
VAT|ضريبة القيمة المضافة
VAT amt|مبلغ الضريبة
Amount in words:|المبلغ كتابةً:
VAT summary|ملخص الضريبة
Total incl. VAT|الإجمالي شامل الضريبة
Notes:|ملاحظات:
Terms:|الشروط:
Authorized Signatory|المفوّض بالتوقيع
Headquarters|المقر الرئيسي
Direct contact|التواصل المباشر
Regulatory|الجهات التنظيمية
SWIFT / BIC|سويفت / BIC
IFSC (India)|IFSC (الهند)
Document|المستند
Due date|تاريخ الاستحقاق
Your reference|مرجعكم
Client PO / ref.|أمر شراء / مرجع العميل
From (your company)|من (شركتكم)
Company name|اسم الشركة
Trade licence no.|رقم الرخصة التجارية
Phone|الهاتف
Email|البريد الإلكتروني
Address|العنوان
Bill to (client / party)|فاتورة إلى (العميل / الطرف)
Company / party name *|اسم الشركة / الطرف *
Client company / party|شركة العميل / الطرف
Concerned person|الشخص المعني
Contact number|رقم التواصل
Client TRN|الرقم الضريبي للعميل
Client TRN (if VAT registered)|الرقم الضريبي للعميل (إن كان مسجلاً)
Country|الدولة
Lines|البنود
Quantity|الكمية
Remove line|حذف البند
Our bank account (for payment)|حسابنا البنكي (للدفع)
Client / party account details|بيانات حساب العميل / الطرف
Show on the invoice|إظهار في الفاتورة
Notes & terms|الملاحظات والشروط
Notes (shown on the invoice)|ملاحظات (تظهر في الفاتورة)
Terms & conditions|الشروط والأحكام
Mode|الوضع
Pay to (our bank account)|الدفع إلى (حسابنا البنكي)
Bank name|اسم البنك
Account name (beneficiary)|اسم الحساب (المستفيد)
Account number|رقم الحساب
Account currency|عملة الحساب
Bank country|دولة البنك
Currency|العملة
AED per 1 unit|درهم لكل وحدة
Subtotal|المجموع الفرعي
Total|الإجمالي
Total (AED)|الإجمالي (درهم)
Sent|مرسلة
Part paid|مدفوعة جزئياً
Posted to accounts as|مرحّلة في الحسابات باسم
Customer in accounts|العميل في الحسابات
Invoice layout & lines|تصميم الفاتورة وبنودها
Review before sending or downloading|راجع قبل الإرسال أو التنزيل
Show on the document:|إظهار في المستند:
Undo all changes|التراجع عن كل التغييرات
Review before sending|المراجعة قبل الإرسال
Review mode|وضع المراجعة
Show or hide parts|إظهار أو إخفاء الأجزاء
Download PDF|تنزيل PDF
E-mail|إرسال بالبريد
Monthly deals-closed target|هدف الصفقات المغلقة شهرياً
Deals per active agent, per month|صفقات لكل وكيل نشط شهرياً
Minimum per department|الحد الأدنى لكل قسم
Sales — fixed target|المبيعات — هدف ثابت
Leasing — fixed target|التأجير — هدف ثابت
Save targets|حفظ الأهداف
Targets saved|تم حفظ الأهداف
Sample figures|أرقام تجريبية
Targets|الأهداف
Back to SWK OS|العودة إلى نظام SWK
Monthly deal targets|أهداف الصفقات الشهرية
Automatic|تلقائي
Loading the brokerage figures…|جارٍ تحميل أرقام الوساطة…
Colour palette|لوحة الألوان
Commission revenue|إيرادات العمولات
Forecast|التوقعات
Deals (approx.)|الصفقات (تقريباً)
Enquiries by time|الاستفسارات حسب الوقت
Open deals|الصفقات المفتوحة
Brokerage performance|أداء الوساطة
Open commissions|فتح العمولات
Search deals|بحث الصفقات
Client|العميل
Value|القيمة
Stage|المرحلة
No deals here|لا توجد صفقات هنا
Try another stage or clear the search.|جرّب مرحلة أخرى أو امسح البحث.
VAT on commission (5%)|ضريبة القيمة المضافة على العمولة (5%)
Commission incl. VAT|العمولة شاملة الضريبة
Activity|النشاط
Invite|دعوة
You|أنت
You have unsaved changes|لديك تغييرات غير محفوظة
Discard|تجاهل
More|المزيد
Mark all read|تحديد الكل كمقروء
Nothing new.|لا جديد.
Year|السنة
Key figures|الأرقام الرئيسية
Pipeline value|قيمة خط الصفقات
Deals closed|الصفقات المغلقة
Lead conversion|تحويل العملاء المحتملين
Lead sources|مصادر العملاء
Deal figures|أرقام الصفقات
Deal stage|مرحلة الصفقة
Property and commission|العقار والعمولة
Client and payment|العميل والدفع
Your profile|ملفك الشخصي
Full name|الاسم الكامل
Role|الدور
Appearance|المظهر
Theme|السمة
Company details|بيانات الشركة
Time zone|المنطقة الزمنية
Offices|المكاتب
Office hours|ساعات العمل
Team|الفريق
Invite by email|دعوة عبر البريد
Unsaved changes|تغييرات غير محفوظة
More pages|صفحات أخرى
Workspace and tools|مساحة العمل والأدوات
In this section|في هذا القسم
Average deal value|متوسط قيمة الصفقة
Commission, last 30 days|العمولة، آخر 30 يوماً
Leads this month|العملاء هذا الشهر
Sales leads|عملاء المبيعات
Leasing leads|عملاء التأجير
New portal leads|عملاء جدد من البوابات
Offers on the table|العروض المطروحة
Expiring documents|مستندات قاربت على الانتهاء
Developer launches|إطلاقات المطورين
Referrals & website|الإحالات والموقع
Dubizzle & walk-ins|دوبيزل والزوار
Weekly report|التقرير الأسبوعي
Market updates|تحديثات السوق
Client messages|رسائل العملاء
Company manual|دليل الشركة
Enquiry|استفسار
Contract|عقد
Light|فاتح
Dark|داكن
Settings|الإعدادات
Tasks|المهام
Clients|العملاء
Reset|إعادة الضبط
Customise|تخصيص
Add a field, column or section|إضافة حقل أو عمود أو قسم
Section names on the form|أسماء الأقسام في النموذج
Built-in fields|الحقول الأساسية
Field|الحقل
Shown as|يظهر باسم
On form|في النموذج
List column|عمود في القائمة
Required|إلزامي
System|النظام
Shown|ظاهر
Hidden|مخفي
New field|حقل جديد
Label *|التسمية *
Key (stored as)|المفتاح (يحفظ باسم)
Section on the form|القسم في النموذج
Custom fields (default)|حقول مخصصة (افتراضي)
New section name|اسم القسم الجديد
Options (comma separated)|الخيارات (مفصولة بفواصل)
Help text|نص المساعدة
Also show as a list column|إظهاره كذلك كعمود في القائمة
Add field|إضافة حقل
Your fields on this screen|حقولك في هذه الشاشة
Column|العمود
My Warnings|إنذاراتي
Warnings issued to you by the Owner. Read each one, then acknowledge it, or dispute it and explain why. Acknowledging means you have received it, not that you agree; you can still add your response.|الإنذارات الصادرة إليك من المالك. اقرأ كل إنذار ثم أقرّ باستلامه، أو اعترض عليه واشرح السبب. الإقرار يعني أنك استلمته وليس أنك توافق عليه، ويمكنك إضافة ردك.
Your response (optional when acknowledging, required to dispute)|ردك (اختياري عند الإقرار، وإلزامي عند الاعتراض)
You have a warning to read and acknowledge|لديك إنذار للاطلاع عليه والإقرار به
Daily tasks, tasks completed today and closings this month, for every person in each department.|المهام اليومية والمنجزة اليوم والصفقات المغلقة هذا الشهر، لكل موظف في كل قسم.
Off-Plan Sales|مبيعات على الخارطة
Secondary Sales|مبيعات السوق الثانوي
Not yet in a department|غير مُسند إلى قسم بعد
`
for (const line of RAW2.split('\n')) { const i = line.indexOf('|'); if (i > 0) { const k = line.slice(0, i).trim(); if (!AR[k]) AR[k] = line.slice(i + 1).trim() } }
