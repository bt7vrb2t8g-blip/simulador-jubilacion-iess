
EdadImposicionesIntegral = read.delim( 'EdadImposicionesIntegral.tsv', sep = '\t' )
EdadImposicionesUrgente = read.delim( 'EdadImposicionesUrgente.tsv', sep = '\t' )
EdadImposicionesComision = read.delim( 'EdadImposicionesComision.tsv', sep = '\t' )
EdadImposicionesBase = read.delim( 'EdadImposicionesBase.tsv', sep = '\t' )

t = 2026 #año actual
x = 50 #edad actual del afiliado (diciembre de 2026)
a = 0 #imposiciones actuales del afiliado (diciembre de 2026)
s = 'H' #sexo del afiliado

#año, edad, y número de imposiciones con que se jubilaría sin reforma
tB = max( 2026 + 55 - x, 2026 )
xB = max( 55, x )
aB = a + 12 * ( tB - 2026 )

i = max( which( EdadImposicionesBase$Edad <= xB ) )
j = t - 2022
while( EdadImposicionesBase[ i, j ] > aB ){
  tB = tB + 1
  xB = xB + 1
  aB = aB + 12
  i = i + 1
  j = j + 1
}
print( c( tB, xB, EdadImposicionesBase[ i, j ] ) ) 

#año, edad, y número de imposiciones con que se jubilaría con la reforma integral
tI = max( 2026 + 55 - x, 2026 )
xI = max( 55, x )
aI = a + 12 * ( tI - 2026 )

i = max( which( EdadImposicionesIntegral$Edad <= xI ) )
j = t - 2022
while( EdadImposicionesIntegral[ i, j ] > aI ){
  tI = tI + 1
  xI = xI + 1
  aI = aI + 12
  i = i + 1
  j = j + 1
}
print( c( tI, xI, EdadImposicionesIntegral[ i, j ] ) ) 

#año, edad, y número de imposiciones con que se jubilaría con la reforma urgente
tU = max( 2026 + 55 - x, 2026 )
xU = max( 55, x )
aU = a + 12 * ( tU - 2026 )

i = max( which( EdadImposicionesUrgente$Edad <= xU ) )
j = t - 2022
while( EdadImposicionesUrgente[ i, j ] > aU ){
  tU = tU + 1
  xU = xU + 1
  aU = aU + 12
  i = i + 1
  j = j + 1
}
print( c( tU, xU, EdadImposicionesUrgente[ i, j ] ) )

#año, edad, y número de imposiciones con que se jubilaría con la reforma de la comisión
tC = max( 2026 + 55 - x, 2026 )
xC = max( 55, x )
aC = a + 12 * ( tC - 2026 )

i = max( which( EdadImposicionesComision$Edad <= xC ) )
j = t - 2022
while( EdadImposicionesComision[ i, j ] > aC ){
  tC = tC + 1
  xC = xC + 1
  aC = aC + 12
  i = i + 1
  j = j + 1
}
print( c( tC, xC, EdadImposicionesComision[ i, j ] ) ) 
