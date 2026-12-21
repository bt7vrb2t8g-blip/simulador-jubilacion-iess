
library( data.table )

#####
# load( paste0( parametros$RData_dem, 'proyecciones_2024.RData' ) )
# 
# S21B = S21
# B2179B = B2179
# S22B = S22
# B2279B = B2279
# S23B = S23
# B2379B = B2379
# S27B = S27
# B2779B = B2779
# 
# load( paste0( parametros$RData_dem, 'proyeccionesSinCurso160_2024.RData' ) )
# 
# S21I = S21
# B2179I = B2179
# S22I = S22
# B2279I = B2279
# S23I = S23
# B2379I = B2379
# S27I = S27
# B2779I = B2779
# 
# load( paste0( parametros$RData_dem, 'proyeccionesUrgente_2024.RData' ) )
# 
# S21U = S21
# B2179U = B2179
# S22U = S22
# B2279U = B2279
# S23U = S23
# B2379U = B2379
# S27U = S27
# B2779U = B2779
# 
# load( paste0( parametros$RData_dem, 'proyeccionesComision_2024.RData' ) )
# 
# S21C = S21
# B2179C = B2179
# S22C = S22
# B2279C = B2279
# S23C = S23
# B2379C = B2379
# S27C = S27
# B2779C = B2779
# 
# save( S21B, B2179B, S22B, B2279B,
#       S23B, B2379B, S27B, B2779B,
#       S21I, B2179I, S22I, B2279I,
#       S23I, B2379I, S27I, B2779I,
#       S21U, B2179U, S22U, B2279U,
#       S23U, B2379U, S27U, B2779U,
#       S21C, B2179C, S22C, B2279C,
#       S23C, B2379C, S27C, B2779C,
#       IPC, CFB, SBU, Poblacion,
#       file = 'salarios.RData' )
#####

load( 'salarios.RData' )

load( 'IESS_tm_tabla_dinamica_05-08-2026.RData' )

EdadImposicionesIntegral = read.delim( 'EdadImposicionesIntegral.tsv', sep = '\t' )
EdadImposicionesUrgente = read.delim( 'EdadImposicionesUrgente.tsv', sep = '\t' )
EdadImposicionesComision = read.delim( 'EdadImposicionesComision.tsv', sep = '\t' )
EdadImposicionesBase = read.delim( 'EdadImposicionesBase.tsv', sep = '\t' )

EdadImposicionesIntegral[ is.na( EdadImposicionesIntegral ) ] <- 999
EdadImposicionesUrgente[ is.na( EdadImposicionesUrgente ) ] <- 999
EdadImposicionesComision[ is.na( EdadImposicionesComision ) ] <- 999
EdadImposicionesBase[ is.na( EdadImposicionesBase ) ] <- 999

t = 2026 #año actual
x = 60 #edad actual del afiliado (diciembre de 2026)
a = 10 * 12 #imposiciones actuales del afiliado (diciembre de 2026)
s = 'H' #sexo del afiliado
sal = 600 #salario promedio del afiliado con el que esperqa jubilarse

####sin reforma
tB = t
xB = x
aB = a

i = max( which( EdadImposicionesBase$Edad <= xB ) )
j = tB - 2022
while( EdadImposicionesBase[ i, j ] > aB ){
  tB = tB + 1
  xB = xB + 1
  aB = aB + 12
  i = i + 1
  j = j + 1
}
reqB = EdadImposicionesBase[ i, j ]
nMAB = 5
coefB = ifelse( floor( aB / 12 ) <= 35, # corregido: años, no meses
 0.4375 + ( floor( aB / 12 ) - 5 ) * 0.0125,
                ifelse( floor( aB / 12 ) == 36, 0.8325,
                        ifelse( floor( aB / 12 ) == 37, 0.8605,
                                ifelse( floor( aB / 12 ) == 38, 0.8970,
                                        ifelse( floor( aB / 12 ) == 39, 0.9430, 1 + ( floor( aB / 12 ) - 40 ) * 0.0125 ) ) ) ) )
salB = sal
pensB = coefB * salB
pensB = min( max( pensB, ifelse( floor( aB / 12 ) <= 10, 0.50,
                                 ifelse( floor( aB / 12 ) <= 20, 0.60,
                                         ifelse( floor( aB / 12 ) <= 30, 0.70,
                                                 ifelse( floor( aB / 12 ) <= 35, 0.80,
                                                         ifelse( floor( aB / 12 ) <= 39, 0.90, 1.00 ) ) ) ) ) * max( SBU[ as.character( tB ), , , ] ) ),
             ifelse( floor( aB / 12 ) <= 14, 2.50,
                     ifelse( floor( aB / 12 ) <= 19, 3.00,
                             ifelse( floor( aB / 12 ) <= 24, 3.50,
                                     ifelse( floor( aB / 12 ) <= 29, 4.00,
                                             ifelse( floor( aB / 12 ) <= 34, 4.50,
                                                     ifelse( floor( aB / 12 ) <= 39, 5.00, 5.50 ) ) ) ) ) ) * max( SBU[ as.character( tB ), , , ] ) )

PPerB = 0.0674
PPatB = 0.0432

# s21 = S27B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s22 = S22B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s23 = S23B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s27 = S27B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# 
# k = which.min( abs( sal - c( s21, s22, s23, s27 ) ) )
# 
# if( k == 1 ){
#   rel = sal / S21B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubB = rel * S21B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
#   pensB = rel * B2179B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
# } else if ( k == 2 ){
#   rel = sal / S22B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubB = rel * S22B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
#   pensB = rel * B2279B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
# } else if ( k == 3 ){
#   rel = sal / S23B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubB = rel * S23B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
#   pensB = rel * B2379B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
# } else if ( k == 4 ){
#   rel = sal / S27B[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubB = rel * S27B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
#   pensB = rel * B2779B[ as.character( tB ), as.character( xB ), as.character( floor( aB / 12 ) ), s ]
# }

###reforma integral
tI = t
xI = x
aI = a

i = max( which( EdadImposicionesIntegral$Edad <= xI ) )
j = tI - 2022
while( EdadImposicionesIntegral[ i, j ] > aI ){
  tI = tI + 1
  xI = xI + 1
  aI = aI + 12
  i = i + 1
  j = j + 1
}
reqI = EdadImposicionesIntegral[ i, j ]
nMAI = ifelse( tI <= 2027, 5,
               ifelse( tI == 2028, 10,
                       ifelse( tI == 2029, 15,
                               ifelse( tI == 2030, 20,
                                       ifelse( tI == 2031, 25, 25 + tI - 2031 ) ) ) ) )
nMAI = min( floor( aI / 12 ), nMAI )
paramImpo = round( ( 0.5 + ( 0.8 - 0.5 ) / ( 1 + exp( -0.1385 * ( floor( aI / 12 ) - 25 ) ) ) ) - 0.5 , 4 )
paramEdad = round( ( 0.8 + ( 1.2 - 0.8 ) / ( 1 + exp( -0.4 * ( xI - 65 ) ) ) ), 4 )
paramIngr = round( ( 1.2 + ( 0.8 - 1.2 ) / ( 1 + exp( -8 * ( floor( 20 * sal / max( CFB[ as.character( tI - 1 ), , , ] ) ) / 20 - 1 ) ) ) ), 4 )
paramRSop = round( ( 0.8 + ( 1.2 - 0.8 ) / ( 1 + exp( -2 * ( floor( 10 * sum( Poblacion[ as.character( tI - 1 ), as.character( 20:64 ), , ] ) / sum( Poblacion[ as.character( tI - 1 ), as.character( 65:100 ), , ] ) ) / 10 - 4 ) ) ) ), 4 ) 
coefI = min( 0.85, paramImpo * paramEdad * paramIngr * paramRSop + 0.5 )
bcalI = min( max( sal, 0.25 * max( CFB[ as.character( tI ), , , ] ) ), 3.00 * max( CFB[ as.character( tI ), , , ] ) ) 
pensI = coefI * bcalI
pensI = min( max( pensI, ifelse( bcalI >= 0.50 * max( CFB[ as.character( tI ), , , ] ), 0.25, 0.15 ) * max( CFB[ as.character( tI ), , , ] ) ),
             2.50 * max( CFB[ as.character( tI ), , , ] ) )

PTotI = ifelse( tI <= 2027, 0.1106,
                ifelse( tI == 2028, 0.2000,
                        ifelse( tI == 2029, 0.2010,
                                ifelse( tI == 2030, 0.2030,
                                        ifelse( tI == 2031, 0.2070,
                                                ifelse( tI == 2032, 0.2130,
                                                        ifelse( tI == 2033, 0.2210,
                                                                ifelse( tI == 2034, 0.2310, 0.2431 ) ) ) ) ) ) ) )
Param = ifelse( tI <= 2027, 0,
                ifelse( tI == 2028, -1.090314,
                        ifelse( tI == 2029, -1.116776,
                                ifelse( tI == 2030, -1.14048,
                                        ifelse( tI == 2031, -1.161479,
                                                ifelse( tI == 2032, -1.18058,
                                                        ifelse( tI == 2033, -1.198127,
                                                                ifelse( tI == 2034, -1.214439, -1.23565 ) ) ) ) ) ) ) )
PPerI = ifelse( tI <= 2027, 0.0674,
                round( PTotI * ( ( 0.175 - ( 0.35 - 0.175 ) ) + ( ( 0.35 - ( 0.175 - ( 0.35 - 0.175 ) ) ) ) /
                  ( 1 + exp( Param * ( floor( 20 * max( 0.25, sal / max( CFB[ as.character( tI ), , , ] ) ) ) / 20 - 0.25 ) ) ) ), 4 ) )
PPatI = ifelse( tI <= 2027, 0.0432, 0.0851 )
PEstI = ifelse( tI <= 2027, 0, PTotI - PPerI - PPatI )

# s21 = S27I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s22 = S22I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s23 = S23I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s27 = S27I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# 
# k = which.min( abs( sal - c( s21, s22, s23, s27 ) ) )
# 
# if( k == 1 ){
#   rel = sal / S21I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubI = rel * S21I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
#   pensI = rel * B2179I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
# } else if ( k == 2 ){
#   rel = sal / S22I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubI = rel * S22I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
#   pensI = rel * B2279I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
# } else if ( k == 3 ){
#   rel = sal / S23I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubI = rel * S23I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
#   pensI = rel * B2379I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
# } else if ( k == 4 ){
#   rel = sal / S27I[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubI = rel * S27I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
#   pensI = rel * B2779I[ as.character( tI ), as.character( xI ), as.character( floor( aI / 12 ) ), s ]
# }

#reforma urgente
tU = t
xU = x
aU = a

i = max( which( EdadImposicionesUrgente$Edad <= xU ) )
j = tU - 2022
while( EdadImposicionesUrgente[ i, j ] > aU ){
  tU = tU + 1
  xU = xU + 1
  aU = aU + 12
  i = i + 1
  j = j + 1
}
reqU = EdadImposicionesUrgente[ i, j ]
nMAU = min( floor( aU / 12 ),  ifelse( tU <= 2027, 5, 5 + tU - 2027 ) )
paramImpo = round( ( 0.5 + ( 0.8 - 0.5 ) / ( 1 + exp( -0.1385 * ( floor( aU / 12 ) - 25 ) ) ) ) - 0.5 , 4 ) # corregido: aU (antes aI)
paramEdad = round( ( 0.8 + ( 1.2 - 0.8 ) / ( 1 + exp( -0.4 * ( xU - 65 ) ) ) ), 4 ) # corregido: xU (antes xI)
coefU = paramImpo * paramEdad + 0.5
salU = sal
pensU = coefU * salU
pensU = min( max( pensU, ifelse( floor( aU / 12 ) <= 10, 0.50,
                                 ifelse( floor( aU / 12 ) <= 20, 0.60,
                                         ifelse( floor( aU / 12 ) <= 30, 0.70,
                                                 ifelse( floor( aU / 12 ) <= 35, 0.80,
                                                         ifelse( floor( aU / 12 ) <= 39, 0.90, 1.00 ) ) ) ) ) * max( SBU[ as.character( tU ), , , ] ) ),
             ifelse( floor( aU / 12 ) <= 14, 2.50,
                     ifelse( floor( aU / 12 ) <= 19, 3.00,
                             ifelse( floor( aU / 12 ) <= 24, 3.50,
                                     ifelse( floor( aU / 12 ) <= 29, 4.00,
                                             ifelse( floor( aU / 12 ) <= 34, 4.50,
                                                     ifelse( floor( aU / 12 ) <= 39, 5.00, 5.50 ) ) ) ) ) ) * max( SBU[ as.character( tU ), , , ] ) )
PPerU = ifelse( tU <= 2027, 0.0674,
                ifelse( tU == 2028, 0.0694,
                        ifelse( tU == 2029, 0.0704,
                                ifelse( tU == 2030, 0.0714,
                                        ifelse( tU == 2031, 0.0724,
                                                ifelse( tU == 2032, 0.0734,
                                                        ifelse( tU == 2033, 0.0744,
                                                                ifelse( tU == 2034, 0.0754,
                                                                        ifelse( tU == 2035, 0.0764,
                                                                                ifelse( tU == 2036, 0.0774, 0.0784 ) ) ) ) ) ) ) ) ) )

PPatU = ifelse( tU <= 2027, 0.0432,
                ifelse( tU == 2028, 0.0496,
                        ifelse( tU == 2029, 0.0506,
                                ifelse( tU == 2030, 0.0516,
                                        ifelse( tU == 2031, 0.0526,
                                                ifelse( tU == 2032, 0.0536,
                                                        ifelse( tU == 2033, 0.0546,
                                                                ifelse( tU == 2034, 0.0556,
                                                                        ifelse( tU == 2035, 0.0566,
                                                                                ifelse( tU == 2036, 0.0576, 0.0586 ) ) ) ) ) ) ) ) ) )

# s21 = S27U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s22 = S22U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s23 = S23U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s27 = S27U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# 
# k = which.min( abs( sal - c( s21, s22, s23, s27 ) ) )
# 
# if( k == 1 ){
#   rel = sal / S21U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubU = rel * S21U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
#   pensU = rel * B2179U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
# } else if ( k == 2 ){
#   rel = sal / S22U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubU = rel * S22U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
#   pensU = rel * B2279U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
# } else if ( k == 3 ){
#   rel = sal / S23U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubU = rel * S23U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
#   pensU = rel * B2379U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
# } else if ( k == 4 ){
#   rel = sal / S27U[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubU = rel * S27U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
#   pensU = rel * B2779U[ as.character( tU ), as.character( xU ), as.character( floor( aU / 12 ) ), s ]
# }

#reforma comisión
tC = t
xC = x
aC = a

i = max( which( EdadImposicionesComision$Edad <= xC ) )
j = tC - 2022
while( EdadImposicionesComision[ i, j ] > aC ){
  tC = tC + 1
  xC = xC + 1
  aC = aC + 12
  i = i + 1
  j = j + 1
}
reqC = EdadImposicionesComision[ i, j ]
nMAC = min( 30, floor( aC / 12 ), ifelse( tC <= 2027, 5, 5 + tC - 2027 ) )
coefCant = ifelse( floor( aC / 12 ) <= 35, # corregido: años, no meses
 0.4375 + ( floor( aC / 12 ) - 5 ) * 0.0125,
                ifelse( floor( aC / 12 ) == 36, 0.8325,
                        ifelse( floor( aC / 12 ) == 37, 0.8605,
                                ifelse( floor( aC / 12 ) == 38, 0.8970,
                                        ifelse( floor( aC / 12 ) == 39, 0.9430, 1 + ( floor( aC / 12 ) - 40 ) * 0.0125 ) ) ) ) )
salC = sal
pensCant = coefCant * salC
pensCant = min( max( pensCant, ifelse( floor( aC / 12 ) <= 10, 0.50,
                                 ifelse( floor( aC / 12 ) <= 20, 0.60,
                                         ifelse( floor( aC / 12 ) <= 30, 0.70,
                                                 ifelse( floor( aC / 12 ) <= 35, 0.80,
                                                         ifelse( floor( aC / 12 ) <= 39, 0.90, 1.00 ) ) ) ) ) * max( SBU[ as.character( tC ), , , ] ) ),
             ifelse( floor( aC / 12 ) <= 14, 2.50,
                     ifelse( floor( aC / 12 ) <= 19, 3.00,
                             ifelse( floor( aC / 12 ) <= 24, 3.50,
                                     ifelse( floor( aC / 12 ) <= 29, 4.00,
                                             ifelse( floor( aC / 12 ) <= 34, 4.50,
                                                     ifelse( floor( aC / 12 ) <= 39, 5.00, 5.50 ) ) ) ) ) ) * max( SBU[ as.character( tC ), , , ] ) )
coefC = ( ( floor( aC / 12 ) / iess_dinamica[ seguro == 'SGO' & grupo == 'Pensionistas vejez' & sexo == 'T' & x == xC & t == tC, ]$ext ) /
            ( 40 / iess_dinamica[ seguro == 'SGO' & grupo == 'Pensionistas vejez' & sexo == 'T' & x == '70' & t == tC, ]$ext ) ) * 0.60
if ( length( coefC ) > 0 ) coefC = min( 0.60, coefC ) # agregado: el porcentaje no pasa del 60 % (estudio)
pensC = ( max( a, 0 ) * pensCant + ( aC - max( a, 0 ) ) * ( coefC * salC + 0.5 * max( SBU[ as.character( tC ), , , ] ) ) ) / aC
pensC = min( pensC, 2500 * max( IPC[ as.character( tC ), , , ] ) / max( IPC[ as.character( t ), , , ] ) )

PPerC = 0.0674
PPatC = 0.0432

# s21 = S27C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s22 = S22C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s23 = S23C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# s27 = S27C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
# 
# k = which.min( abs( sal - c( s21, s22, s23, s27 ) ) )
# 
# if( k == 1 ){
#   rel = sal / S21C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubC = rel * S21C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
#   pensC = rel * B2179C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
# } else if ( k == 2 ){
#   rel = sal / S22C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubC = rel * S22C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
#   pensC = rel * B2279C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
# } else if ( k == 3 ){
#   rel = sal / S23C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubC = rel * S23C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
#   pensC = rel * B2379C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
# } else if ( k == 4 ){
#   rel = sal / S27C[ as.character( t ), as.character( x ), as.character( floor( a / 12 ) ), s ]
#   sjubC = rel * S27C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
#   pensC = rel * B2779C[ as.character( tC ), as.character( xC ), as.character( floor( aC / 12 ) ), s ]
# }

print( paste( t, x, a, sal ) )
print( paste( tB, xB, aB, reqB, floor( aB / 12 ), nMAB, round( coefB , 4 ), round( pensB, 2 ), PPerB, PPatB,
              round( max( SBU[ as.character( tB ), , , ] ), 2 ), round( max( CFB[ as.character( tB ), , , ] ), 2 ) ) )
print( paste( tI, xI, aI, reqI, floor( aI / 12 ), nMAI, round( coefI , 4 ), round( pensI, 2 ), PPerI, PPatI,
              round( max( SBU[ as.character( tI ), , , ] ), 2 ), round( max( CFB[ as.character( tI ), , , ] ), 2 ) ) )
print( paste( tU, xU, aU, reqU, floor( aU / 12 ), nMAU, round( coefU , 4 ), round( pensU, 2 ), PPerU, PPatU,
              round( max( SBU[ as.character( tU ), , , ] ), 2 ), round( max( CFB[ as.character( tU ), , , ] ), 2 ) ) )
print( paste( tC, xC, aC, reqC, floor( aC / 12 ), nMAC, round( coefC , 4 ), round( pensC, 2 ), PPerC, PPatC,
              round( max( SBU[ as.character( tC ), , , ] ), 2 ), round( max( CFB[ as.character( tC ), , , ] ), 2 ) ) )
