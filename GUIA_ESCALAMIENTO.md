# 🚀 Guía de Escalamiento Horizontal

## 🎯 Objetivo

Ejecutar múltiples instancias del script en paralelo para aumentar el throughput total.

## 📊 Configuraciones Disponibles

| Instancias | CONCURRENCY/inst | Total CONC | Throughput Esperado |
|------------|------------------|------------|---------------------|
| 1 | 40 | 40 | 281 docs/min |
| 2 | 20 | 40 | 480 docs/min |
| 3 | 13 | 39 | 540 docs/min |
| 6 | 8 | 48 | 720 docs/min |

## 🚀 Inicio Rápido

### Opción 1: 2 Instancias (Recomendado para Empezar)

```bash
# Windows
start-2-instances.bat

# Se abrirán 2 ventanas de terminal
# Cada una procesará la mitad de los RFCs
```

### Opción 2: 3 Instancias (Balance)

```bash
# Windows
start-3-instances.bat
```

### Opción 3: 6 Instancias (Máximo)

```bash
# Windows
start-6-instances.bat
```

## 📋 Cómo Funciona

### División de RFCs

```
Total RFCs: 180

Con 6 instancias:
- Instance 1: RFCs 1, 7, 13, 19, ... (30 RFCs)
- Instance 2: RFCs 2, 8, 14, 20, ... (30 RFCs)
- Instance 3: RFCs 3, 9, 15, 21, ... (30 RFCs)
- Instance 4: RFCs 4, 10, 16, 22, ... (30 RFCs)
- Instance 5: RFCs 5, 11, 17, 23, ... (30 RFCs)
- Instance 6: RFCs 6, 12, 18, 24, ... (30 RFCs)

Cada instancia procesa RFCs diferentes (sin colisiones)
```

### Puertos de Métricas

```
Instance 1: http://localhost:3000/metrics
Instance 2: http://localhost:3001/metrics
Instance 3: http://localhost:3002/metrics
Instance 4: http://localhost:3003/metrics
Instance 5: http://localhost:3004/metrics
Instance 6: http://localhost:3005/metrics
```

## 📊 Monitoreo

### Ver Logs de Cada Instancia

Cada instancia se ejecuta en su propia ventana de terminal.

**Busca en los logs:**
```
🔀 Modo Multi-Instancia:
   Instancia: 2/6
   RFCs asignados: 30/180
   Total CONCURRENCY del sistema: 48
```

### Verificar Throughput Total

```
Instance 1: 120 docs/min
Instance 2: 120 docs/min
Instance 3: 120 docs/min
Instance 4: 120 docs/min
Instance 5: 120 docs/min
Instance 6: 120 docs/min

Total: 720 docs/min ✅
```

## ⚠️ Consideraciones Importantes

### 1. Carga en el API

```
6 instancias × 8 CONCURRENCY = 48 requests simultáneos

¿El API puede manejar 48 requests simultáneos?
- Pruebas anteriores: Colapsa con >50
- 48 está en el límite

Monitorea:
- Latencia del API
- Timeouts
- Si aumentan mucho, reduce instancias
```

### 2. Recursos del Sistema

```
Por instancia:
- CPU: ~10-20%
- RAM: ~200MB
- Red: ~5 Mbps

6 instancias:
- CPU: ~60-120% (necesitas 2+ cores)
- RAM: ~1.2GB
- Red: ~30 Mbps

Verifica que tu sistema tenga recursos suficientes
```

### 3. Detener Instancias

**Para detener:**
- Cierra cada ventana de terminal individualmente
- O presiona Ctrl+C en cada ventana

**IMPORTANTE:** Espera a que cada instancia termine limpiamente antes de cerrar.

## 🔧 Ajustar Configuración

### Cambiar CONCURRENCY

Edita el archivo `.env.horizontal-6-instances`:

```env
# Reducir si el API se satura
CONCURRENCY=6  # En lugar de 8

# Aumentar si el API puede manejar más
CONCURRENCY=10
```

### Cambiar Número de Instancias

Usa el script correspondiente:
- `start-2-instances.bat` → 2 instancias
- `start-3-instances.bat` → 3 instancias
- `start-6-instances.bat` → 6 instancias

## 📈 Resultados Esperados

### Con API Actual (4s latencia)

```
2 instancias: 480 docs/min
3 instancias: 540 docs/min
6 instancias: 720 docs/min (máximo alcanzable)
```

### Con API Optimizado (1s latencia)

```
2 instancias: 2,400 docs/min
3 instancias: 3,600 docs/min
6 instancias: 7,200 docs/min
```

## 🎯 Recomendaciones

### Para Empezar

```bash
# Empieza con 2 instancias
start-2-instances.bat

# Monitorea por 15 minutos:
# - Latencia del API
# - Timeouts
# - Throughput

# Si todo va bien, aumenta a 3
start-3-instances.bat
```

### Si el API se Satura

**Síntomas:**
- Latencia >10s
- Timeouts >20%
- Throughput baja en lugar de subir

**Solución:**
```
1. Detén todas las instancias
2. Reduce CONCURRENCY en .env
3. Reinicia con menos instancias
```

### Si Todo Va Bien

```
1. Aumenta gradualmente el número de instancias
2. Monitorea constantemente
3. Detente cuando veas degradación
```

## 📋 Checklist

Antes de ejecutar:
- [ ] Verificar que el API esté funcionando
- [ ] Verificar recursos del sistema (CPU, RAM)
- [ ] Hacer backup de .env actual
- [ ] Decidir número de instancias (empezar con 2)

Durante la ejecución:
- [ ] Monitorear logs de cada instancia
- [ ] Verificar latencia del API
- [ ] Verificar timeouts
- [ ] Calcular throughput total

Después:
- [ ] Verificar que todos los RFCs se procesaron
- [ ] Revisar logs de errores
- [ ] Documentar resultados

## 🚨 Troubleshooting

### Problema: Instancias no inician

**Solución:**
```bash
# Verificar que Node.js esté instalado
node --version

# Verificar que .env exista
dir .env

# Ejecutar una instancia manualmente
set INSTANCE_ID=1
set TOTAL_INSTANCES=2
set CONCURRENCY=20
node index.js
```

### Problema: API se satura

**Síntomas:**
- Latencia >10s
- Timeouts >30%

**Solución:**
```
1. Detener todas las instancias
2. Reducir CONCURRENCY a 6
3. Reiniciar con 2-3 instancias
```

### Problema: Instancias procesan los mismos RFCs

**Verificar:**
```
# En los logs de cada instancia, busca:
🔀 Modo Multi-Instancia:
   Instancia: X/Y
   RFCs asignados: Z/180

# Cada instancia debe tener RFCs diferentes
```

## ✅ Conclusión

El escalamiento horizontal te permite:
- ✅ Aumentar throughput linealmente
- ✅ Procesar más rápido sin cambiar el código
- ✅ Aprovechar múltiples cores del CPU

**Limitación:** El API sigue siendo el cuello de botella.

**Máximo alcanzable con API actual:** ~720 docs/min (6 instancias)

**Para más throughput:** Necesitas optimizar el API primero.

---

**Fecha:** 2026-02-13
**Throughput máximo:** 720 docs/min (6 instancias)
**Recomendación:** Empezar con 2 instancias
