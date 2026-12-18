"""
Énumérations normalisées SyAnBank.

⚠️ POINT DE COUPLAGE IA : ces valeurs sont échangées avec le SyAnBank AI Engine.
Toute modification doit être validée avec l'équipe IA et reportée dans
docs/API_CONTRACT.md.
"""
from django.db import models


class AccountStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Actif"
    RESTRICTED = "RESTRICTED", "Restreint (débits interdits)"
    BLOCKED = "BLOCKED", "Bloqué (débits et crédits interdits)"


class SessionStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    REVOKED = "REVOKED", "Révoquée"
    EXPIRED = "EXPIRED", "Expirée"


class TransactionStatus(models.TextChoices):
    PENDING_ANALYSIS = "PENDING_ANALYSIS", "En attente d'analyse IA"
    PENDING_VERIFICATION = "PENDING_VERIFICATION", "En attente de vérification client"
    SUSPENDED = "SUSPENDED", "Suspendue"
    COMPLETED = "COMPLETED", "Exécutée"
    REJECTED = "REJECTED", "Rejetée"
    FAILED = "FAILED", "Échouée"


TRANSACTION_OPEN_STATUSES = (
    TransactionStatus.PENDING_ANALYSIS,
    TransactionStatus.PENDING_VERIFICATION,
    TransactionStatus.SUSPENDED,
)


class TransactionType(models.TextChoices):
    TRANSFER = "TRANSFER", "Virement"
    PAYMENT = "PAYMENT", "Paiement commerçant"


class Channel(models.TextChoices):
    WEB = "WEB", "Web"
    MOBILE = "MOBILE", "Mobile"
    API = "API", "API"


class LedgerDirection(models.TextChoices):
    DEBIT = "DEBIT", "Débit"
    CREDIT = "CREDIT", "Crédit"


class RiskLevel(models.TextChoices):
    LOW = "LOW", "Faible"
    MEDIUM = "MEDIUM", "Moyen"
    HIGH = "HIGH", "Élevé"
    CRITICAL = "CRITICAL", "Critique"


RISK_ORDER = {RiskLevel.LOW: 0, RiskLevel.MEDIUM: 1, RiskLevel.HIGH: 2, RiskLevel.CRITICAL: 3}


class AIDecision(models.TextChoices):
    ALLOW = "ALLOW", "Autoriser"
    SUSPEND = "SUSPEND", "Suspendre"
    REJECT = "REJECT", "Rejeter"
    VERIFY = "VERIFY", "Vérifier auprès du client"


class IncidentType(models.TextChoices):
    FRAUD = "FRAUD", "Fraude"
    CYBER = "CYBER", "Cyberattaque"


class IncidentStatus(models.TextChoices):
    OPEN = "OPEN", "Ouvert"
    INVESTIGATING = "INVESTIGATING", "En investigation"
    CONTAINED = "CONTAINED", "Contenu"
    RESOLVED = "RESOLVED", "Résolu"
    FALSE_POSITIVE = "FALSE_POSITIVE", "Faux positif"


INCIDENT_OPEN_STATUSES = (IncidentStatus.OPEN, IncidentStatus.INVESTIGATING, IncidentStatus.CONTAINED)


class Origin(models.TextChoices):
    AI = "AI", "Moteur IA"
    LOCAL = "LOCAL", "Règle locale"
    ADMIN = "ADMIN", "Administrateur"
    CLIENT = "CLIENT", "Client"


class ActionType(models.TextChoices):
    REVOKE_SESSION = "REVOKE_SESSION"
    REVOKE_ALL_SESSIONS = "REVOKE_ALL_SESSIONS"
    SUSPEND_TRANSACTION = "SUSPEND_TRANSACTION"
    REJECT_TRANSACTION = "REJECT_TRANSACTION"
    RESTRICT_ACCOUNT = "RESTRICT_ACCOUNT"
    RATE_LIMIT_SOURCE = "RATE_LIMIT_SOURCE"
    REQUEST_VERIFICATION = "REQUEST_VERIFICATION"
    NOTIFY_CLIENT = "NOTIFY_CLIENT"
    NOTIFY_ADMIN = "NOTIFY_ADMIN"
    MONITOR_ACCOUNT = "MONITOR_ACCOUNT"


class ActionStatus(models.TextChoices):
    PENDING = "PENDING", "En cours"
    SUCCESS = "SUCCESS", "Succès vérifié"
    FAILED = "FAILED", "Échec"


class TargetType(models.TextChoices):
    SESSION = "SESSION"
    CUSTOMER = "CUSTOMER"
    ACCOUNT = "ACCOUNT"
    TRANSACTION = "TRANSACTION"
    IP = "IP"
    INCIDENT = "INCIDENT"


class VerificationStatus(models.TextChoices):
    PENDING = "PENDING", "En attente"
    CONFIRMED = "CONFIRMED", "Confirmée"
    DENIED = "DENIED", "Refusée"
    EXPIRED = "EXPIRED", "Expirée"


class SecurityEventType(models.TextChoices):
    LOGIN_SUCCESS = "LOGIN_SUCCESS"
    LOGIN_FAILED = "LOGIN_FAILED"
    ACCOUNT_LOCKED = "ACCOUNT_LOCKED"
    LOGIN_WHILE_LOCKED = "LOGIN_WHILE_LOCKED"
    SUSPICIOUS_INPUT = "SUSPICIOUS_INPUT"
    RATE_LIMITED = "RATE_LIMITED"
    TRANSFER_VELOCITY = "TRANSFER_VELOCITY"
    SESSION_ANOMALY = "SESSION_ANOMALY"
    LOGIN_IP_THROTTLED = "LOGIN_IP_THROTTLED"
    INVALID_SERVICE_CREDENTIALS = "INVALID_SERVICE_CREDENTIALS"
    INVALID_SIGNATURE = "INVALID_SIGNATURE"
    ACCESS_DENIED = "ACCESS_DENIED"
    AGENT_ACTION_THROTTLED = "AGENT_ACTION_THROTTLED"
    INTEGRITY_VIOLATION = "INTEGRITY_VIOLATION"
    API_THROTTLED = "API_THROTTLED"
    BENEFICIARY_ENUMERATION = "BENEFICIARY_ENUMERATION"
    BENEFICIARY_ADDED = "BENEFICIARY_ADDED"
    STEP_UP_FAILED = "STEP_UP_FAILED"
    CUSTOMER_REGISTERED = "CUSTOMER_REGISTERED"


class BeneficiaryStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Actif"
    INACTIVE = "INACTIVE", "Inactif"


class RateLimitScope(models.TextChoices):
    IP = "IP"
    CUSTOMER = "CUSTOMER"
    ACCOUNT = "ACCOUNT"


class NotificationRecipient(models.TextChoices):
    CLIENT = "CLIENT"
    ADMIN = "ADMIN"


class OutboundEventType(models.TextChoices):
    CYBER_ANALYSIS = "CYBER_ANALYSIS"  # POST /api/analyze/cyber
    ACTION_RESULT = "ACTION_RESULT"  # POST /api/events/action-result
    CLIENT_RESPONSE = "CLIENT_RESPONSE"  # POST /api/events/client-response


class OutboundStatus(models.TextChoices):
    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"


class AnalysisType(models.TextChoices):
    FRAUD = "FRAUD"
    CYBER = "CYBER"


class ActorType(models.TextChoices):
    CLIENT = "CLIENT"
    ADMIN = "ADMIN"
    AI_AGENT = "AI_AGENT"
    SYSTEM = "SYSTEM"
