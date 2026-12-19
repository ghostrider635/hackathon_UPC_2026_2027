"""Read-only admin monitoring. Service credentials never reach the browser."""
import requests
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone
from apps.ai_integration.models import AIAnalysis


def snapshot():
    cached = cache.get('web:agent-monitor')
    if cached is not None:
        return cached
    result = {'checked_at': timezone.now().isoformat(), 'available': False,
              'mode': settings.AI_MODE, 'health': {}, 'activity': [],
              'analysis_count': AIAnalysis.objects.count(), 'error': None}
    if settings.AI_MODE != 'http':
        result['error'] = 'La banque utilise le simulateur ; aucun journal réel du moteur n’est consulté.'
    else:
        try:
            with requests.Session() as client:
                client.trust_env = False
                client.headers['Authorization'] = 'Bearer ' + settings.AI_SERVICE_API_KEY
                health = client.get(settings.AI_BASE_URL.rstrip('/')+'/health', timeout=3,
                                    verify=settings.AI_TLS_CA_BUNDLE or True, allow_redirects=False)
                health.raise_for_status()
                data = health.json()
                if not isinstance(data, dict):
                    raise ValueError('Invalid health')
                result['health'] = {k: data.get(k) for k in ('model','ollama_available','use_local_llm','simulate_bank_actions')}
                activity = client.get(settings.AI_BASE_URL.rstrip('/')+'/api/activity', timeout=3,
                                      verify=settings.AI_TLS_CA_BUNDLE or True, allow_redirects=False)
                activity.raise_for_status()
                rows = activity.json()
                if not isinstance(rows, list):
                    raise ValueError('Invalid activity')
                result['activity'] = [r for r in rows[-100:] if isinstance(r, dict)]
                result['available'] = True
        except (requests.RequestException, ValueError):
            result['error'] = 'Journal du moteur inaccessible. Les analyses enregistrées par la banque restent disponibles dans le fil des décisions.'
    cache.set('web:agent-monitor', result, 3)
    return result
